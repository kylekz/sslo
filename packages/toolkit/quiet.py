"""Switches off the ads, trackers and support emails of the game. Both patchers use it."""

import struct
import sys
from typing import NamedTuple

# Instructions of arm64, which both versions run on
RETURN = bytes.fromhex("c0035fd6")
RETURN_FALSE = bytes.fromhex("00008052") + RETURN
NOTHING = bytes.fromhex("1f2003d5")


def jump(start: int, target: int) -> bytes:
    return struct.pack("<I", 0x14000000 | (target - start) // 4 & 0x3FFFFFF)


class Change(NamedTuple):
    """Instructions to replace in the compiled C# code. Both versions of the game are final, so the places are fixed."""

    # For whoever looks it up with re/dis.sh
    method: str
    offset: int
    before: str
    after: bytes


ANDROID_CODE = [
    # The title screen waits for this. Without the test for it, Firebase counts as started, and the game goes on
    Change("FirebaseControl::Initialize", 0xD32674, "08010034", NOTHING),
    # These would start Firebase as well
    Change("FirebaseControl::OnDestroy", 0xD32734, "f30f1ef8", RETURN),
    Change("DeepLinkControl::Start", 0x1250674, "f44fbea9", RETURN),
    # Google ads and all networks behind AdX
    Change("GoogleMobileAdsScript::InitADX", 0xD45BAC, "f50f1df8", RETURN),
    Change("GoogleMobileAdsScript::StartPreload", 0xD45DEC, "08c44039", RETURN),
    Change("TrackingControl::Open", 0x14E32A4, "f30f1ef8", RETURN),
    Change("TrackingControl::SetUserID", 0x14E38A0, "f44fbea9", RETURN),
    Change("TapjoyComponent::Start", 0x24FF860, "f44fbea9", RETURN),
    Change("ADControl.OfferwallTapjoy::SetPlacement", 0xCE778C, "f44fbea9", RETURN),
    Change("AdPopcornControl::get_IsOnAdPopcorn", 0x122DA10, "fd7bbfa9fd030091", RETURN_FALSE),
    Change("FacebookControl::Init", 0xD2D7D0, "f657bda9", RETURN),
    # Unity's services only report about the billing library, which works without them: answers Task.CompletedTask
    Change("UnityServices::InitializeAsync", 0x259E644, "ff8303d1", jump(0x259E644, 0x1E53E74)),
    # The support button opens the page with the terms, OnEventTermAndCondition, instead of an email to Dalcomsoft
    Change("SettingAssist::OnEventSupport", 0xFE127C, "f30f1ef8", jump(0xFE127C, 0xFE1720)),
]


# The same changes in the iPhone version, and two for what starts there without C#
IPHONE_CODE = [
    Change("FirebaseControl::Initialize", 0x270D898, "08010034", NOTHING),
    Change("FirebaseControl::OnDestroy", 0x270D954, "fa67bba9", RETURN),
    Change("DeepLinkControl::Start", 0x26D1D4C, "f85fbca9", RETURN),
    Change("GoogleMobileAdsScript::InitADX", 0x2212D70, "f657bda9", RETURN),
    Change("GoogleMobileAdsScript::StartPreload", 0x2212FAC, "f44fbea9", RETURN),
    Change("TrackingControl::Open", 0x248C038, "fc6fbaa9", RETURN),
    Change("TrackingControl::SetUserID", 0x248C65C, "f44fbea9", RETURN),
    Change("TapjoyComponent::Start", 0x37BA86C, "f44fbea9", RETURN),
    Change("ADControl.OfferwallTapjoy::SetPlacement", 0x250F844, "f657bda9", RETURN),
    Change("AdPopcornControl::get_IsOnAdPopcorn", 0x21CB31C, "fd7bbfa9fd030091", RETURN_FALSE),
    Change("FacebookControl::Init", 0x2708FDC, "f657bda9", RETURN),
    Change("UnityServices::InitializeAsync", 0x37DC6E4, "ff8303d1", jump(0x37DC6E4, 0x39E4A94)),
    Change("SettingAssist::OnEventSupport", 0x23ECB70, "f44fbea9", jump(0x23ECB70, 0x23ED044)),
    Change("+[FBUnityInterface load]", 0x1F85E8, "f44fbea9", RETURN),
    # Skips the question whether the app may track the player, which comes up at the first start
    Change("application:didFinishLaunchingWithOptions:", 0x14AA8, "c0000034", jump(0x14AA8, 0x14AC0)),
]


# The settings of Unity's own cloud services begin with a switch for all of them, and then the address for reports
REPORTS = b"\x2b\0\0\0https://api.uca.cloud.unity3d.com/v1/events"
UNITY_SETTINGS = {b"\x01\0\0\0" + REPORTS: b"\0\0\0\0" + REPORTS}


def change_code(program: bytes, changes: list[Change]) -> bytes:
    changed = bytearray(program)
    for method, offset, before, after in changes:
        place = slice(offset, offset + len(after))
        if program[place].hex() != before:
            sys.exit(f"{method} is not where it should be, is this version 3.12.4?")
        changed[place] = after
    return bytes(changed)


# Android starts the providers in this list with the app, before any code of the game runs. The rest belongs to them.
ANDROID_PARTS = (
    "adpopcorn_",
    "applovin.",
    "com.adxcorp.",
    "com.applovin.",
    "com.bytedance.",
    "com.dalcomsoft.fcm.",
    "com.facebook.",
    "com.fyber.",
    "com.gomfactory.",
    "com.google.android.datatransport.",
    "com.google.android.gms.ads.",
    "com.google.android.gms.measurement.",
    "com.google.android.gms.messaging.",
    "com.google.firebase.",
    "com.google.unity.ads.",
    "com.igaworks.",
    "com.kakao.",
    "com.mbridge.",
    "com.tapjoy.",
    "com.unity3d.services.",
    "firebase_",
    # Permissions for the advertising ID, for where the game was installed from, and for push messages
    "android.permission.ACCESS_ADSERVICES_",
    "com.dalcomsoft.sslo.permission.C2D_MESSAGE",
    "com.google.android.c2dm.",
    "com.google.android.finsky.",
    "com.google.android.gms.permission.AD_ID",
)
KEPT = {
    # The game's own window, despite its name
    "com.google.firebase.MessagingUnityPlayerActivity",
    # Apps to share pictures with
    "com.instagram.android",
    "com.twitter.android",
}

# Elements that can go one by one. Others belong to the one around them, such as the action of an intent.
REMOVABLE = {"activity", "meta-data", "permission", "provider", "receiver", "service", "uses-permission"}

STRING_POOL, START_ELEMENT, END_ELEMENT = 0x0001, 0x0102, 0x0103
UTF8 = 1 << 8


def read_strings(pool: bytes) -> list[str]:
    count, _, flags, start = struct.unpack_from("<4I", pool, 8)
    strings = []
    for offset in struct.unpack_from(f"<{count}I", pool, 28):
        at = start + offset
        if flags & UTF8:
            # Two lengths, in characters and in bytes, each with one byte or two
            at += 2 if pool[at] & 0x80 else 1
            at += 2 if pool[at] & 0x80 else 1
            strings.append(pool[at : pool.index(b"\0", at)].decode())
        else:
            (length,) = struct.unpack_from("<H", pool, at)
            strings.append(pool[at + 2 : at + 2 + length * 2].decode("utf-16-le"))
    return strings


def change_manifest(manifest: bytes) -> bytes:
    """Leaves out elements by their android:name. The file is a list of chunks, with the text of all of them in the first."""
    kind, header, _ = struct.unpack_from("<HHI", manifest)
    kept, strings, depth, at = [], [], 0, header
    while at < len(manifest):
        chunk_kind, _, size = struct.unpack_from("<HHI", manifest, at)
        chunk = manifest[at : at + size]
        at += size
        if chunk_kind == STRING_POOL:
            strings = read_strings(chunk)
        if chunk_kind == START_ELEMENT and (depth > 0 or is_unwanted(chunk, strings)):
            depth += 1
        if depth == 0:
            kept.append(chunk)
        if chunk_kind == END_ELEMENT and depth > 0:
            depth -= 1
    body = b"".join(kept)
    return struct.pack("<HHI", kind, header, header + len(body)) + body


def is_unwanted(element: bytes, strings: list[str]) -> bool:
    tag, start, size, count = struct.unpack_from("<i3H", element, 20)
    for index in range(count):
        _, name, value = struct.unpack_from("<3i", element, 16 + start + index * size)
        if strings[name] == "name" and value >= 0:
            if strings[value] in KEPT:
                return False
            # Ad networks look for 160 other apps, such as banks, to find out about the player
            if strings[tag] == "package":
                return True
            return strings[tag] in REMOVABLE and strings[value].startswith(ANDROID_PARTS)
    return False
