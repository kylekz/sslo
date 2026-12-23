"""Lets the game use the whole screen of an iPhone Duo. Usage: scenes.py <app>

iOS leaves part of the screen black for apps built with an SDK older than 27.1, and closes newer ones that do not use scenes.
This raises the SDK version the game reports, and makes it load SceneAdapter, which adds the scenes.
"""

import plistlib
import struct
import sys
from pathlib import Path

SDK_VERSION = 27 << 16 | 1 << 8
ADAPTER = b"@executable_path/Frameworks/SceneAdapter.dylib"
HEADER_SIZE = 32
LOAD_DYLIB = 0xC
BUILD_VERSION = 0x32
SCENES = {
    "UIApplicationSupportsMultipleScenes": False,
    "UISceneConfigurations": {
        "UIWindowSceneSessionRoleApplication": [
            {"UISceneConfigurationName": "Default", "UISceneDelegateClassName": "SceneAdapter"}
        ]
    },
}


def adapt(executable: bytearray) -> None:
    count, size = struct.unpack_from("<II", executable, 16)
    position = HEADER_SIZE
    for _ in range(count):
        command, length = struct.unpack_from("<II", executable, position)
        if command == BUILD_VERSION:
            struct.pack_into("<I", executable, position + 16, SDK_VERSION)
        position += length
    name = ADAPTER + b"\0" * (8 - len(ADAPTER) % 8)
    load = struct.pack("<6I", LOAD_DYLIB, 24 + len(name), 24, 0, 0, 0) + name
    # The new command goes into the unused space before the code
    if any(executable[position : position + len(load)]):
        sys.exit("no room for another load command")
    executable[position : position + len(load)] = load
    struct.pack_into("<II", executable, 16, count + 1, size + len(load))


def main(app: Path) -> None:
    executable = app / "SuperStarLOONA"
    code = bytearray(executable.read_bytes())
    adapt(code)
    executable.write_bytes(code)
    info = app / "Info.plist"
    info.write_bytes(plistlib.dumps(plistlib.loads(info.read_bytes()) | {"UIApplicationSceneManifest": SCENES}))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
