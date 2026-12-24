import struct
class Bin:
    def __init__(b, so, meta):
        b.d = open(so, 'rb').read(); b.m = open(meta, 'rb').read()
        b.segs = []; b.rel = {}
        b.elf() if b.d[:4] == b'\x7fELF' else b.macho()
        H = struct.unpack_from('<66i', b.m, 0); b.sec = lambda i: (H[2+2*i], H[3+2*i])
        b.so_ = b.sec(2)[0]
    def elf(b):
        d = b.d
        phoff = struct.unpack_from('<Q', d, 32)[0]; n = struct.unpack_from('<H', d, 56)[0]
        for i in range(n):
            ty, fl, off, va, pa, fsz, msz, al = struct.unpack_from('<IIQQQQQQ', d, phoff+56*i)
            if ty == 1: b.segs.append((va, off, fsz, msz, fl & 1))
            if ty == 2: dyn = (off, fsz)
        tags = dict(struct.iter_unpack('<QQ', d[dyn[0]:dyn[0]+dyn[1]]))
        if 7 in tags:
            o = b.off(tags[7])
            for r, info, add in struct.iter_unpack('<QQq', d[o:o+tags[8]]):
                if info & 0xffffffff == 1027: b.rel[r] = add
    def macho(b):
        """Thin 64-bit files. Uses sections instead of segments, because __TEXT also contains data."""
        d = b.d; o = 32; segs = []
        for _ in range(struct.unpack_from('<I', d, 16)[0]):
            cmd, size = struct.unpack_from('<II', d, o)
            if cmd == 0x19:
                segs.append(struct.unpack_from('<Q', d, o+24)[0])
                for s in range(o+72, o+size, 80):
                    va, sz, off, _, _, _, fl = struct.unpack_from('<QQ5I', d, s+32)
                    # Sections of types 1 and 12 are filled with zeros and not in the file
                    b.segs.append((va, off, 0 if fl & 0xff in (1, 12) else sz, sz, fl >> 31))
            if cmd == 0x80000022: b.rebase(segs, *struct.unpack_from('<II', d, o+8))
            o += size
    def rebase(b, segs, o, size):
        """Runs the opcodes that list every pointer. The file already has their values, as if loaded at its own address."""
        d = b.d; end = o+size; va = 0
        def uleb():
            nonlocal o
            v = s = 0
            while True:
                x = d[o]; o += 1; v |= (x & 0x7f) << s; s += 7
                if x < 0x80: return v
        while o < end:
            op, imm = d[o] >> 4, d[o] & 15; o += 1; n = skip = 0
            if op == 2: va = segs[imm]+uleb()
            elif op == 3: va += uleb()
            elif op == 4: va += 8*imm
            elif op == 5: n = imm
            elif op == 6: n = uleb()
            elif op == 7: n = 1; skip = uleb()
            elif op == 8: n = uleb(); skip = uleb()
            for _ in range(n):
                b.rel[va] = struct.unpack_from('<Q', d, b.off(va))[0]; va += 8+skip
    def off(b, va):
        for v, o, f, m, _ in b.segs:
            if v <= va < v+f: return va-v+o
        return None
    def va(b, off):
        return next(off-o+v for v, o, f, _, _ in b.segs if o <= off < o+f)
    def q(b, va):
        if va in b.rel: return b.rel[va]
        o = b.off(va); return struct.unpack_from('<Q', b.d, o)[0] if o is not None else None
    def cstr(b, va):
        o = b.off(va); return b.d[o:b.d.index(b'\0', o)].decode('utf8', 'replace') if o is not None else None
    def ms(b, i):
        o = b.so_+i; return b.m[o:b.m.index(b'\0', o)].decode('utf8', 'replace')
