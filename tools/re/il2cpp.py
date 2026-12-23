import struct
class Bin:
    def __init__(b, so, meta):
        b.d = open(so, 'rb').read(); b.m = open(meta, 'rb').read()
        d = b.d
        phoff = struct.unpack_from('<Q', d, 32)[0]; n = struct.unpack_from('<H', d, 56)[0]
        b.segs = []; dyn = None
        for i in range(n):
            ty, fl, off, va, pa, fsz, msz, al = struct.unpack_from('<IIQQQQQQ', d, phoff+56*i)
            if ty == 1: b.segs.append((va, off, fsz, msz, fl))
            if ty == 2: dyn = (off, fsz)
        b.tags = {}
        for o in range(dyn[0], dyn[0]+dyn[1], 16):
            t, v = struct.unpack_from('<QQ', d, o); b.tags[t] = v
        b.rel = {}
        if 7 in b.tags:
            o = b.off(b.tags[7])
            for r, info, add in struct.iter_unpack('<QQq', d[o:o+b.tags[8]]):
                if info & 0xffffffff == 1027: b.rel[r] = add
        H = struct.unpack_from('<66i', b.m, 0); b.sec = lambda i: (H[2+2*i], H[3+2*i])
        b.so_ = b.sec(2)[0]
    def off(b, va):
        for v, o, f, m, _ in b.segs:
            if v <= va < v+f: return va-v+o
        return None
    def q(b, va):
        if va in b.rel: return b.rel[va]
        o = b.off(va); return struct.unpack_from('<Q', b.d, o)[0] if o is not None else None
    def cstr(b, va):
        o = b.off(va); return b.d[o:b.d.index(b'\0', o)].decode('utf8', 'replace') if o is not None else None
    def ms(b, i):
        o = b.so_+i; return b.m[o:b.m.index(b'\0', o)].decode('utf8', 'replace')
