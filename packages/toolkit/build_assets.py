"""Builds the files the game downloads from its CDN out of the unpacked fan build.

Usage: build_assets.py <base-url>      e.g. build_assets.py http://10.0.2.2:8080/cdn

Reads work/fan and work/app, writes cdn/ in the folder GAME_FILES, or in work/ if that is not set:
  tables/       every data table in the format the client expects
  media/        files the client stores byte-reversed, turned back around
  index.json    path below the base URL -> file, as the server sees it
  context.json  the `result` of Platform.checkAssetBundle
  missing.json  URLs the tables lead to that we have no file for

Also writes catalog/ there, the same tables as plain JSON for the server to read its rules from.
"""

import base64
import gzip
import json
import os
import re
import struct
import subprocess
import sys
import zlib
from collections import defaultdict
from collections.abc import Iterator
from pathlib import Path
from typing import NamedTuple
from urllib.parse import unquote, urlsplit

import seq

ROOT = Path(__file__).resolve().parents[2]
FAN = ROOT / "work/fan"
# The tables contain the address of the server, so two servers need a folder each
OUTPUT = ROOT / os.environ.get("GAME_FILES", "work")
CDN = OUTPUT / "cdn"
CATALOG = OUTPUT / "catalog"
METADATA = ROOT / "work/app/base/assets/bin/Data/Managed/Metadata/global-metadata.dat"
MASTER = FAN / "bundle/master"
RESOURCES = FAN / "bundle/resources"
STATIC = FAN / "bundle/static"
CACHES = [FAN / "cache/asiudgasg", FAN / "bundle/asiudgasg"]
TABLE_CACHE = CACHES[0] / "sdisgkdc"

# Every table 3.12.4 registers a parser for, in its order, with the client's short file name
TABLES = {
    "ComebackAttendanceData": "cad", "GameConfigData": "gcd", "LanguageData": "lgd", "LocaleData": "lcd",
    "LocalePopupData": "lpd", "ExtraResourceData": "erd", "ThemeData": "tmd", "ThemeTypeData": "ttd",
    "ArtistData": "atd", "ArtistTypeData": "att", "MajorGroupData": "mgd", "GroupData": "grd", "ProfileData": "prd",
    "MusicData": "msd", "CardGradeBonusData": "cgd", "CardBalanceData": "cbd", "CardData": "cdd",
    "CardSellData": "csd", "CardIntensifyData": "cid", "SelectCardData": "scd", "CommonData": "cmm",
    "InputCharRangeData": "icd", "HiddenGameData": "hgd", "LeagueWeeklyInfoData": "lwi",
    "LeagueWeeklyRewardData": "lwr", "DalcomStageRewardData": "slr", "NpcData": "npd", "AttendanceData": "add",
    "AttendanceConsecutiveData": "acd", "SpecialUserData": "sur", "PrismData": "pis", "MyRecordData": "mrc",
    "WorldRecordData": "wrc", "LiveThemeData": "ltd", "LiveThemeGifData": "ltg", "LiveThemeCardData": "ltc",
    "LiveThemeSoundData": "lto", "LiveThemePackageData": "ltp", "CollectionAchievementData": "cac",
    "CollectionPointData": "cap", "LobbyBgData": "lbg", "LobbyBgStoreData": "lbs", "StarPassData": "sps",
    "StarPassStoreData": "spi", "PremiumPassRewardData": "ppr", "FreePassRewardData": "fpr", "PassMissionData": "pms",
    "ArtistPackData": "atp", "ArtistStoreData": "ats", "HelpData": "gde", "MyStoreData": "mse",
    "MyStoreInfoData": "msI", "CardPackYearData": "cpy", "CardStoreData": "cds", "CardInvenExpandStoreData": "ces",
    "HeadphoneStoreData": "hps", "RhythmPointStoreData": "rps", "RecommendStoreData": "rcs",
    "SpecialStoreData": "dcs", "CashPurchaseEventData": "ced", "UpdateNoticeData": "und", "WordFilterData": "wfd",
    "PopupStoreData": "sts", "CollectEventData": "cet", "MissionDetailData": "mdd", "MissionData": "mss",
    "EventMissionData": "emd", "EventManagementData": "emt", "PopupHelpData": "php", "DiamondStoreData": "dis",
    "FreeDiamondStoreData": "fds", "PointRewardData": "pre", "StoreMenuData": "smp", "StoreHomeData": "shomep",
    "EventAttendanceData": "eat", "AttendanceManagementData": "amt", "PlaytimeAttendanceData": "pta",
    "EventSelectCardData": "smesc", "SpecialTypeData": "spt", "ShareHashtagData": "sht",
    "MusicContentsTabData": "mct", "MusicContentsData": "mc",
}  # fmt: skip


class Media(NamedTuple):
    """How the client turns a table column into downloads and into names in its cache."""

    folder: str
    # Added to the URL's file name -> added to the row's code to name the cached file
    names: dict[str, str]
    extension: str = ".i.bytes"


def image(folder: str, suffix: str = "") -> Media:
    return Media(f"asodhsg/{folder}", {"": suffix})


def localized(folder: str, before: str = "", after: str = "") -> Media:
    return Media(f"asodhsg/{folder}", {"_enUS": f"{before}_en{after}", "_koKR": f"{before}_ko{after}"})


def card_edge(large: str, small: str, collection: str, zoom: str) -> Media:
    names = {"_Large": large, "_Small": small, "_Collection": collection, "_Zoom": zoom}
    return Media("asodhsg/aoeiwhslc/uhex", names)


def store(folder: str) -> dict[str, Media]:
    return {"productImage": localized(folder), "productBgImage": localized(folder, after="_s")}


LIVE_THEME = "zxczvxcvewg/awegawe"

# Read from the *Path getters of the client's *Control.Data classes
COLUMNS: dict[str, dict[str, Media]] = {
    "atd": {
        "nameImage": image("vhydigygvd"),
        "nameImageZoom": image("vhydigygvd", "_z"),
        "profileImage": image("xcvzbnsdosi"),
        "emptyImageSmall": image("sdhgauwehdnu", "_s"),
        "emptyImageLarge": image("sdhgauwehdnu", "_l"),
    },
    "atp": {
        "UIReadyBT": image("holkjb", "_rb"),
        "UIStartBT": image("holkjb", "_sb"),
        "UIMusicSeletBT": image("holkjb", "_mb"),
    },
    "ats": {"productImage": image("yhntgb", "_p"), "descriptionImage": image("iuygbcoq", "_d")},
    "cdd": {
        "cardImageSmall": image("wadceg", "_s"),
        "cardImageLarge": image("wadceg", "_l"),
        "cardImageLargeRemove": image("wadceg", "_r"),
        "zoomUpCardImage": image("wadceg", "_zui"),
        "zoomUpCardVideoPreview": image("wadceg", "_zuvp"),
    },
    "cds": {
        "productImage": localized("wehgswoi/wadceg"),
        "productBgImage": localized("wehgswoi/jklfds", after="_s"),
    },
    "ced": store("iuhfdsxckjcxn"),
    "ces": store("wehgswoi/mnmcnxmnmnjfh"),
    "cet": {"eventItemImage": image("ehhxhxhxhaha/dhxaz"), "eventBgImage": image("ehhxhxhxhaha/ygcyxha")},
    "dcs": {
        "productImage": localized("wehgswoi/uybhjsdhsvb"),
        "productBgImage": localized("wehgswoi/trfvgytrf", after="_s"),
    },
    "dis": store("wehgswoi/zjhxcvasd"),
    "emt": {
        "eventImageMain": localized("tgnbf"),
        "eventImageHead": localized("tgnbf", "_h"),
        "eventImageTail": localized("tgnbf", "_t"),
        "eventImageTailbg": localized("tgnbf", "_t_bg"),
    },
    "grd": {"bestCardbookImage": image("foewghkc"), "emblemImage": image("aweoijs")},
    "hps": store("wehgswoi/hnu"),
    "lbg": {"bgImageSmall": image("weoihxd", "_s"), "bgImageLarge": image("weoihxd", "_l")},
    "ltc": {
        "emptyImageSmall": image(LIVE_THEME, "_es"),
        "emptyImageLarge": image(LIVE_THEME, "_el"),
        "liveThemeImageSmall": image(LIVE_THEME, "_s"),
        "liveThemeImageLarge": image(LIVE_THEME, "_l"),
        "artistBgImage": image(LIVE_THEME, "_bg"),
    },
    "mgd": {"emblemImage": image("aweoijs")},
    "msd": {
        "album": image("woeiurty"),
        "image": image("hcxjx"),
        "sound": Media("dslkjfsdalhh", {"": ""}, ".a.bytes"),
        "previewSound": Media("dslkjfsdalhh/asdlkasdqoweirypqwier", {"": ""}, ".a.bytes"),
        "seqEasy": Media("aweid", {"": "_4"}, ".seq"),
        "seqNormal": Media("aweid", {"": "_7"}, ".seq"),
        "seqHard": Media("aweid", {"": "_13"}, ".seq"),
    },
    "mse": {"productBgImage": localized("wehgswoi/nvbcn")},
    "pis": {"prismImageSmall": image("uhg", "_s"), "prismImageLarge": image("uhg", "_l")},
    "ppr": {"previewImage": localized("eoijsl")},
    "prd": {"profileImage": image("halwuiefjs")},
    "rcs": {**store("wehgswoi/tyhjnvftyg"), "descriptionImage": localized("wehgswoi/tyhjnvftyg", after="_s_d")},
    "rps": store("wehgswoi/ewsxvccewfd"),
    "scd": {"productImage": image("plqaplqdkqpk")},
    "shomep": {
        "bannerContentsKR": image("wehgswoi/hufevcz/kr"),
        "bannerContentsUS": image("wehgswoi/hufevcz/us"),
    },
    "smesc": {"productImage": image("dlqpsxmplqaplqdkqpk")},
    "smp": {
        "bannerContentsKR": image("wehgswoi/oihweg/kr"),
        "bannerContentsUS": image("wehgswoi/oihweg/us"),
    },
    "spi": {"productImage": localized("wehnshdk")},
    "sts": {"productImage": localized("wehgswoi/trfvgytrf")},
    "tmd": {
        "nameImageSmall": image("agewfcbxhaa", "_s"),
        "nameImageLarge": image("agewfcbxhaa", "_l"),
        "nameImageZoom": image("agewfcbxhaa", "_z"),
    },
    # The client's own names for grades C and B lack some underscores
    "ttd": {
        "gradeC": card_edge("c_l", "_c_s", "_c_c", "_c_z"),
        "gradeB": card_edge("b_l", "b_s", "b_c", "_b_z"),
        "gradeA": card_edge("_a_l", "_a_s", "_a_c", "_a_z"),
        "gradeS": card_edge("_s_l", "_s_s", "_s_c", "_s_z"),
        "gradeR": card_edge("_r_l", "_r_s", "_r_c", "_r_z"),
    },
}

# The original CDNs, and the address the fan build replaced one of them with
CDN_HOST = re.compile(
    r"https?://(?:127\.0\.0\.1:8080/cdn"
    r"|(?:d3exy8s96shf22|ddlptvlpr3a8n|d13i7sjdvvio90|d2hl696dqqmbgp)\.cloudfront\.net)(?=/)"
)
URL = re.compile(r'https?://[^\s"\\]+')

# Rows of the config table that show the Google, Facebook and Apple sign-in buttons, which our server cannot support
SOCIAL_LOGIN_SETTINGS = {50, 51, 52}

# The kind of chart -> the channels it draws as lanes. Notes on other channels are never shown.
LANES = {104: range(0, 13, 4), 107: range(0, 13, 2), 113: range(13)}
CHARTS = {"seqEasy": "easyPatternCount", "seqNormal": "normalPatternCount", "seqHard": "hardPatternCount"}

THEME_EXCHANGER = 0
DIAMOND_ICON = 608

CORRECTIONS = {
    # The shop hangs when it is opened on a locked tab, which the + next to diamonds and coins does
    "smp": {3000: {"unLock": True}, 4000: {"unLock": True}, 10000: {"unLock": False}},
    # This costs diamonds, but shows the icon of a currency that is not used
    "dcs": {THEME_EXCHANGER: {"paymentIcon1": DIAMOND_ICON}},
    # The daily missions point at the conditions of an old event, which gives them the wrong text and link
    "mss": {code: {"conditionCode": condition} for code, condition in {0: 108, 1: 106, 2: 107, 3: 102, 4: 103, 5: 105}.items()},
}

# Diamonds were only sold for real money, and our server cannot deliver the other special items
FAR_FUTURE = 4102444800000

MISSING_TEXTS = {
    # The popup for a mission that ended while the list was open: its message and its button
    200200001: "This mission has ended. The list will be updated.",
    200200002: "OK",
    # The button in the settings that turns a member back into a guest
    114004403: "Disconnect",
}

CALENDAR_LAST_YEAR = 2024
CALENDAR_EXTENDED_TO = 2030

# One failed download stops the game from starting, so files we lack get a stand-in
STAND_INS = {".png": STATIC / "blank.png", ".jpg": STATIC / "blank.png", ".ogg": STATIC / "silent.ogg"}


def aes(key: str, data: bytes, *options: str) -> bytes:
    command = ["openssl", "enc", "-aes-256-ecb", "-K", key.encode().hex(), *options]
    return subprocess.run(command, input=data, capture_output=True, check=True).stdout


def find_key(encoded: bytes) -> str:
    """The key is a string in the game, so try each one of the right length on a known table."""
    metadata = METADATA.read_bytes()
    entries, size, text = struct.unpack_from("<3i", metadata, 8)
    block = base64.b64decode(encoded[:64])[:16]
    for length, offset in struct.iter_unpack("<Ii", metadata[entries : entries + size]):
        key = metadata[text + offset : text + offset + length]
        if length == 32 and key.isascii() and aes(key.decode(), block, "-d", "-nopad").startswith(b'[{"'):
            return key.decode()
    sys.exit("no string in the game decrypts the tables")


def encode(key: str, text: str) -> bytes:
    return base64.b64encode(aes(key, text.encode()))


def cached_table(key: str, path: Path) -> str:
    return aes(key, base64.b64decode(gzip.decompress(path.read_bytes())), "-d").decode()


def read_json(path: Path) -> dict:
    return json.loads(path.read_text("utf-8-sig"))


def source(key: str, short: str, served: Path) -> str:
    """Prefers what the CDN last served, then the client's cache, then the fan build's own copy."""
    for path in (served, TABLE_CACHE / f"{short}.bin"):
        # The fan build's edited amt.bin and emt.bin are not in the client's format
        if path.is_file() and path.read_bytes().startswith(b"\x1f\x8b"):
            return cached_table(key, path)
    master = MASTER / f"{short}.json"
    return master.read_text("utf-8-sig") if master.is_file() else "[]"


def read_tables(key: str) -> dict[str, str]:
    context = read_json(TABLE_CACHE / "a.json")["context"]
    tables = {}
    for name, short in TABLES.items():
        file = context[name]["file"].rsplit("/", 1)[-1] if name in context else ""
        tables[short] = source(key, short, FAN / "cache/data" / file)
    # The only copy is the fan build's, which names this column differently from the client
    tables["mgd"] = tables["mgd"].replace('"localeName"', '"integrateLocale"')
    tables["gcd"] = hide_social_login(tables["gcd"])
    tables["add"] = extend_calendar(tables["add"], "years")
    tables["acd"] = extend_calendar(tables["acd"], "year")
    for short, corrections in CORRECTIONS.items():
        tables[short] = correct_rows(tables[short], corrections)
    tables["dis"] = withdraw(tables["dis"], keep=set())
    tables["dcs"] = withdraw(tables["dcs"], keep={THEME_EXCHANGER})
    tables["lcd"] = add_texts(tables["lcd"])
    return tables


def correct_rows(table: str, corrections: dict[int, dict]) -> str:
    rows = json.loads(table)
    return json.dumps([row | corrections.get(row["code"], {}) for row in rows], ensure_ascii=False)


def withdraw(table: str, keep: set[int]) -> str:
    """Hides shop products by moving their start of sale. Login still needs the rows, so they cannot be left out."""
    rows = json.loads(table)
    hidden = {"sellStartAt": FAR_FUTURE, "sellEndAt": None}
    return json.dumps([row if row["code"] in keep else row | hidden for row in rows], ensure_ascii=False)


def add_texts(table: str) -> str:
    rows = json.loads(table)
    languages = rows[0].keys() - {"code"}
    texts = [{"code": code} | dict.fromkeys(languages, text) for code, text in MISSING_TEXTS.items()]
    return json.dumps(rows + texts, ensure_ascii=False)


def extend_calendar(table: str, year_column: str) -> str:
    """The attendance tables stop at the end of 2024, and the lobby crashes on later days. Repeat their last year."""
    rows = json.loads(table)
    last_year = [row for row in rows if row[year_column] == CALENDAR_LAST_YEAR]
    next_code = max(row["code"] for row in rows) + 1
    years = range(CALENDAR_LAST_YEAR + 1, CALENDAR_EXTENDED_TO + 1)
    copies = [row | {year_column: year} for year in years for row in last_year]
    return json.dumps(rows + [row | {"code": code} for code, row in enumerate(copies, next_code)], ensure_ascii=False)


def hide_social_login(config: str) -> str:
    rows = json.loads(config)
    hidden = [row | {"booleanValue": False} if row["code"] in SOCIAL_LOGIN_SETTINGS else row for row in rows]
    return json.dumps(hidden, ensure_ascii=False)


def cdn_path(url: str) -> str:
    return unquote(urlsplit(CDN_HOST.sub("", url)).path)


def in_cache(name: str) -> Path | None:
    return next((cache / name for cache in CACHES if (cache / name).is_file()), None)


def known_files(key: str) -> dict[str, Path]:
    """CDN path -> local file, for every file whose original address was recorded."""
    urls = read_json(STATIC / "meta/asset_pack.json") | read_json(MASTER / "url_shared_map.json")
    urls |= json.loads(cached_table(key, TABLE_CACHE / "url_shared_map.bin"))
    # Sorting puts the newest ?v= of a path last, so it wins
    files = {cdn_path(url): file for url, name in sorted(urls.items()) if (file := in_cache(name))}
    files |= {f"/resources/{p.relative_to(RESOURCES)}": p for p in RESOURCES.rglob("*") if p.is_file()}
    return files


class Download(NamedTuple):
    category: str
    url: str
    cache_name: str | None


def variant(url: str, suffix: str) -> str:
    """Mirrors the client, which only renames images that carry a version."""
    return re.sub(r"\.(png\?v=)", rf"{suffix}.\1", url, flags=re.IGNORECASE) if suffix else url


def downloads(short: str, rows: list[dict]) -> Iterator[Download]:
    """Every file the client may request because of a table."""
    for row in rows:
        for column, value in row.items():
            category = f"{short}.{column}"
            media = COLUMNS.get(short, {}).get(column)
            if media and value:
                for added, suffix in media.names.items():
                    name = f"{media.folder}/{row['code']}{suffix}{media.extension}"
                    yield Download(category, variant(value, added), name)
            elif isinstance(value, str | list):
                for url in URL.findall(value if isinstance(value, str) else " ".join(map(str, value))):
                    yield Download(category, url, None)


def restore(file: Path) -> Path:
    """The client stores live theme images reversed, but downloads them the right way round."""
    if LIVE_THEME not in str(file):
        return file
    target = CDN / "media" / file.name
    target.write_bytes(file.read_bytes()[::-1])
    return target


def resolve(tables: dict[str, str], files: dict[str, Path]) -> tuple[dict[str, int], dict[str, list[str]]]:
    """Completes `files`, and returns the size of each download and the URLs we have nothing for."""
    wanted = [download for short, text in tables.items() for download in downloads(short, json.loads(text))]

    # Rows often share a URL while the cache holds it under only one of their names, so try every row first
    for _, url, cache_name in wanted:
        if cache_name and (file := in_cache(cache_name)):
            files.setdefault(cdn_path(url), file)

    missing: dict[str, set[str]] = defaultdict(set)
    stand_ins: dict[str, Path] = {}
    for category, url, _ in wanted:
        path = cdn_path(url)
        if path not in files:
            missing[category].add(url)
            stand_in = STAND_INS.get(Path(path).suffix.lower())
            if stand_in and CDN_HOST.match(url):
                stand_ins[path] = stand_in
    files |= stand_ins

    sizes = {url: files[path].stat().st_size for _, url, _ in wanted if (path := cdn_path(url)) in files}
    return sizes, {category: sorted(urls) for category, urls in sorted(missing.items())}


def count_notes(chart: Path) -> int:
    parsed = seq.parse(chart.read_bytes())
    lanes = LANES[parsed.info[12]]
    return sum(channel in lanes for _, _, channel, *_ in parsed.events)


def correct_note_counts(songs: str, files: dict[str, Path]) -> str:
    """Stars depend on these, and the songs that the fan build added have made-up numbers."""
    rows = json.loads(songs)
    for row in rows:
        for chart, count in CHARTS.items():
            row[count] = count_notes(files[cdn_path(row[chart])])
    return json.dumps(rows, ensure_ascii=False)


def song_lengths(songs: str, files: dict[str, Path]) -> list[dict]:
    """Lets the server refuse results that arrive sooner than the song could have been played."""
    return [
        {"code": row["code"], "seconds": min(seq.parse(files[cdn_path(row[chart])].read_bytes()).info[2] for chart in CHARTS)}
        for row in json.loads(songs)
    ]


def attendance_rewards(calendar: str) -> list[dict]:
    """The rewards of each day as a list. The client's table has eight sets of columns."""
    return [
        {
            "code": row["code"],
            "year": row["years"],
            "month": row["months"],
            "day": row["days"],
            "rewards": [
                {"icon": row[f"icon{slot}"], "quantity": row[f"quantity{slot}"]}
                for slot in range(1, 9)
                if row[f"icon{slot}"] is not None
            ],
        }
        for row in json.loads(calendar)
    ]


def play_time_rewards(table: str) -> list[dict]:
    """The rewards for keeping the game open. Their code is the number the client asks for."""
    [row] = json.loads(table)
    return [
        {
            "code": slot,
            "minutes": row[f"runningTime{slot}"],
            "icon": row[f"rewardIcon{slot}"],
            "quantity": row[f"rewardQuantity{slot}"],
        }
        for slot in range(1, 7)
    ]


def version(content: bytes) -> int:
    """Derived from the content, so the client downloads a table again exactly when it changed."""
    return zlib.crc32(content) & 0x7FFFFFFF


def served_from(file: Path) -> str:
    """The server always sees our own files in work/cdn, wherever this computer keeps them."""
    if file.is_relative_to(CDN):
        return str("work/cdn" / file.relative_to(CDN))
    return str(file.relative_to(ROOT))


def write_files(key: str, tables: dict[str, str], sizes: dict[str, int], base: str) -> dict[str, Path]:
    """Writes the tables and the asset context, and returns the CDN paths they are served from."""
    context = {"CdnAddress": {"file": f"{base}/", "version": 1}}
    files = {}

    def add(name: str, path: str, content: bytes) -> None:
        file = CDN / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(content)
        files[f"/{path}"] = file
        context[name] = {"file": f"{base}/{path}", "version": version(content)}

    # The only table the client reads without decompressing
    add("AssetURLData", "tables/url2.json", encode(key, CDN_HOST.sub(base, json.dumps(sizes))))
    for name, short in TABLES.items():
        text = encode(key, CDN_HOST.sub(base, tables[short]))
        add(name, f"tables/{short}.json.gz", gzip.compress(text, 1, mtime=0))

    # A first start looks for zip packs below this address. We offer none, so it downloads single files.
    context["AssetPackData"] = {"file": f"{base}/pack", "version": 1}
    empty = CDN / "pack.json"
    empty.write_text(json.dumps({"PackFileCount": 0, "PackFileSize": 0, "UrlMap": {}}))
    files |= {f"/pack/{part}/download.json": empty for part in ("common", "en", "kr")}

    result = {"version": version(json.dumps(context).encode()), "context": context}
    (CDN / "context.json").write_text(json.dumps(result, indent=1))
    return files


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    base = sys.argv[1].rstrip("/")
    (CDN / "media").mkdir(parents=True, exist_ok=True)

    key = find_key(gzip.decompress((TABLE_CACHE / "msd.bin").read_bytes()))
    tables = read_tables(key)
    files = known_files(key)
    sizes, missing = resolve(tables, files)
    tables["msd"] = correct_note_counts(tables["msd"], files)
    files = {path: restore(file) for path, file in files.items()} | write_files(key, tables, sizes, base)

    index = {path: served_from(file) for path, file in sorted(files.items())}
    (CDN / "index.json").write_text(json.dumps(index, indent=0, ensure_ascii=False))
    CATALOG.mkdir(parents=True, exist_ok=True)
    for short, text in tables.items():
        (CATALOG / f"{short}.json").write_text(text)
    for name, rows in {
        "song_lengths": song_lengths(tables["msd"], files),
        "attendance": attendance_rewards(tables["add"]),
        "play_time": play_time_rewards(tables["pta"]),
    }.items():
        (CATALOG / f"{name}.json").write_text(json.dumps(rows))
    (CDN / "missing.json").write_text(json.dumps(missing, indent=1, ensure_ascii=False))

    print(f"{len(tables)} tables, {len(index)} paths, {sum(map(len, missing.values()))} URLs without a file:")
    for category, urls in missing.items():
        print(f"  {category:28}{len(urls):5}  {urls[0]}")


if __name__ == "__main__":
    main()
