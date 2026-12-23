"""Reads and writes the game's .seq chart files. Usage: seq.py <file.seq>..."""
import struct
import sys
from dataclasses import dataclass

INFO = struct.Struct("<iidiidiiiiiiii")
TEMPO = struct.Struct("<iiffdiiddiiddddddii")
INT = struct.Struct("<i")
CHANNEL = struct.Struct("<ii")
EVENT = struct.Struct("<iiiiii")


@dataclass
class Seq:
    info: tuple
    tempos: list[tuple]
    objects: list[tuple[int, bytes]]
    channels: list[tuple]
    events: list[tuple]


def parse(raw: bytes) -> Seq:
    pos = 0

    def take(layout: struct.Struct) -> tuple:
        nonlocal pos
        pos += layout.size
        return layout.unpack_from(raw, pos - layout.size)

    info = take(INFO)
    tempo_count, object_count, channel_count, event_count = info[6:10]
    tempos = [take(TEMPO) for _ in range(tempo_count)]
    objects = []
    for _ in range(object_count):
        (size,) = take(INT)
        data = raw[pos : pos + size]
        pos += size
        objects.append((take(INT)[0], data))
    channels = [take(CHANNEL) for _ in range(channel_count)]
    events = [take(EVENT) for _ in range(event_count)]
    if pos != len(raw):
        raise ValueError(f"{len(raw) - pos} unread bytes")
    return Seq(info, tempos, objects, channels, events)


def build(seq: Seq) -> bytes:
    return b"".join(
        [INFO.pack(*seq.info)]
        + [TEMPO.pack(*t) for t in seq.tempos]
        + [INT.pack(len(data)) + data + INT.pack(prop) for prop, data in seq.objects]
        + [CHANNEL.pack(*c) for c in seq.channels]
        + [EVENT.pack(*e) for e in seq.events]
    )


if __name__ == "__main__":
    for path in sys.argv[1:]:
        raw = open(path, "rb").read()
        seq = parse(raw)
        print(path, "round-trip ok" if build(seq) == raw else "ROUND-TRIP MISMATCH")
        print(f"  {seq.info[2]:.2f}s, {seq.tempos[0][4]:g} BPM, {len(seq.events)} events")
        print("  objects with data:", [(i, d) for i, (_, d) in enumerate(seq.objects) if d][:6])
        print("  events per channel:", {i: c[0] for i, c in enumerate(seq.channels) if c[0]})
        print("  first events (tick, duration, channel, object, property):", [e[:5] for e in seq.events[:4]])
