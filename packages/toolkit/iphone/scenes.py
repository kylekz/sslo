"""Lets the game use the whole screen of an iPhone Duo.

iOS leaves part of the screen black for apps built with an SDK older than 27.1, and closes newer ones that do not use scenes.
This raises the SDK version the game reports, and makes it load SceneAdapter, which adds the scenes.
"""

import struct
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

SDK_VERSION = 27 << 16 | 1 << 8
ADAPTER = b"@executable_path/Frameworks/SceneAdapter.dylib"
HEADER_SIZE = 32
LOAD_DYLIB = 0xC
BUILD_VERSION = 0x32
SETTINGS = {
    # The first version with scenes
    "MinimumOSVersion": "13.0",
    "UIApplicationSceneManifest": {
        "UIApplicationSupportsMultipleScenes": False,
        "UISceneConfigurations": {
            "UIWindowSceneSessionRoleApplication": [
                {"UISceneConfigurationName": "Default", "UISceneDelegateClassName": "SceneAdapter"}
            ]
        },
    },
}


def adapt(original: bytes) -> bytes:
    executable = bytearray(original)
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
    return bytes(executable)


def build_adapter() -> bytes:
    with TemporaryDirectory() as folder:
        library = Path(folder) / "SceneAdapter.dylib"
        subprocess.run(
            ["xcrun", "--sdk", "iphoneos", "clang", "-fobjc-arc", "-dynamiclib", "-target", "arm64-apple-ios13.0"]
            + ["-framework", "UIKit", "-framework", "Foundation", "-install_name", "@rpath/SceneAdapter.dylib"]
            + ["-o", library, Path(__file__).with_name("SceneAdapter.m")],
            check=True,
        )
        return library.read_bytes()
