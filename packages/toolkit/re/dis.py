"""usage: dis.py <cache> <so> <meta> <objdump> regex [regex...]   (matches Class::method)"""
import sys, struct, re, bisect, subprocess, pickle, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from il2cpp import *
cache, SO, META, OD = sys.argv[1:5]
b = Bin(SO, META); m = b.m
tdo, mo, po, fo = b.sec(19)[0], b.sec(5)[0], b.sec(10)[0], b.sec(11)[0]
TD = lambda i: struct.unpack_from('<7iI8i8H2I', m, tdo+88*i)
NT = b.sec(19)[1]//88
# g_MetadataRegistration has the number of types twice, 16 bytes apart, before the field offsets and the type sizes
MREG = b.va(re.search(re.escape(struct.pack('<Q', NT))+b'.{8}'+re.escape(struct.pack('<Q', NT)), b.d, re.S).start())-10*8
types = b.q(MREG+7*8); ntypes = b.q(MREG+6*8)
PRIM = {1:'void',2:'bool',3:'char',4:'sbyte',5:'byte',6:'short',7:'ushort',8:'int',9:'uint',10:'long',11:'ulong',12:'float',13:'double',14:'string',0x18:'IntPtr',0x1c:'object'}
def tptr(p, dep=0):
    if not p or dep > 6: return '?'
    data = b.q(p); k = (struct.unpack_from('<I', b.d, b.off(p+8))[0] >> 16) & 0xff
    if k in PRIM: return PRIM[k]
    if k in (0x11, 0x12): return cname(data & 0xffffffff)
    if k == 0x1d: return tptr(data, dep+1)+'[]'
    if k == 0x15:
        base = tptr(b.q(data), dep+1); ci = b.q(data+8)
        if ci:
            n = b.q(ci); a = b.q(ci+8)
            return base.split('`')[0]+'<'+', '.join(tptr(b.q(a+8*i), dep+1) for i in range(n))+'>'
        return base
    if k in (0x13, 0x1e): return 'T%d' % (data & 0xffff)
    return 'k%#x' % k
def tname(i): return tptr(b.q(types+8*i))
def cname(i):
    t = TD(i); n = b.ms(t[0])
    if t[3] != -1:
        p = b.q(types+8*t[3]); return cname(b.q(p) & 0xffffffff)+'.'+n
    return n
if os.path.exists(cache): meth, addr = pickle.load(open(cache, 'rb'))
else:
    img = []
    io = b.sec(20)[0]
    for i in range(b.sec(20)[1]//40):
        n, _, st, c = struct.unpack_from('<iiiI', m, io+40*i); img.append((b.ms(n), st, c))
    # Each C# library has a record that starts with its name, and g_CodeRegistration a list of pointers to these records
    refs = lambda va: next(r for r, a in b.rel.items() if a == va)
    mods = {}; lo = refs(refs(b.va(b.d.index(b'\0Assembly-CSharp.dll\0')+1)))
    while b.q(lo-8) and b.cstr(b.q(b.q(lo-8)) or 0) and b.cstr(b.q(b.q(lo-8))).endswith('.dll'): lo -= 8
    while True:
        mp = b.q(lo)
        try: nm = b.cstr(b.q(mp))
        except Exception: break
        if not nm or not nm.endswith('.dll'): break
        mods[nm] = (b.q(mp+8), b.q(mp+16)); lo += 8
    meth = {}; addr = {}
    for nm, st, c in img:
        if nm not in mods: continue
        cnt, ptrs = mods[nm]
        for ti in range(st, st+c):
            t = TD(ti); cn = cname(ti)
            for k in range(t[16]):
                mi = t[9]+k; r = struct.unpack_from('<5iI4H', m, mo+32*mi); rid = (r[5] & 0xffffff)-1
                a = b.q(ptrs+8*rid) if rid < cnt else 0
                full = cn+'::'+b.ms(r[0]); meth[mi] = (full, a)
                if a: addr.setdefault(a, full)
    pickle.dump((meth, addr), open(cache, 'wb'))
order = sorted(addr)
def sig(mi):
    r = struct.unpack_from('<5iI4H', m, mo+32*mi)
    return tname(r[2])+' ('+', '.join(tname(struct.unpack_from('<iIi', m, po+12*(r[3]+q))[2])+' '+b.ms(struct.unpack_from('<iIi', m, po+12*(r[3]+q))[0]) for q in range(r[9]))+')'
def fields(ci):
    t = TD(ci); off = b.q(b.q(MREG+11*8)+8*ci); out = []
    for k in range(t[18]):
        n, ty, tok = struct.unpack_from('<iiI', m, fo+12*(t[8]+k))
        o = struct.unpack_from('<I', b.d, b.off(off+4*k))[0] if off else -1
        p = b.q(types+8*ty); at = struct.unpack_from('<I', b.d, b.off(p+8))[0] & 0xffff
        out.append((o, tname(ty), b.ms(n), 'static' if at & 0x10 else '', 'const' if at & 0x40 else ''))
    return out
lo_, ldo = b.sec(0)[0], b.sec(1)[0]
def lit(i):
    n, o = struct.unpack_from('<Ii', m, lo_+8*i); return m[ldo+o:ldo+o+n].decode('utf8', 'replace')
def usage(va):
    o = b.off(va)
    if o is None or va in b.rel: return None
    x = struct.unpack_from('<Q', b.d, o)[0]
    if x >> 32 or not x & 1: return None
    k, i = x >> 29, (x & 0x1ffffffe) >> 1
    try:
        if k == 5: return 'STR '+repr(lit(i))[:300]
        if k in (1, 2): return 'TYPE '+tname(i)
        if k == 3: return 'METHOD '+meth[i][0]
        if k == 6:
            sp = struct.unpack_from('<iii', b.d, b.off(b.q(MREG+9*8)+12*i)); return 'METHODREF '+meth[sp[0]][0]
    except Exception as e: return 'usage k%d i%d' % (k, i)
def dis(a):
    e = order[bisect.bisect_right(order, a)] if bisect.bisect_right(order, a) < len(order) else a+0x400
    e = min(e, a+0x3000)
    t = subprocess.run([OD, '-d', '--no-show-raw-insn', '--no-leading-addr', f'--start-address={a:#x}', f'--stop-address={e:#x}', SO], capture_output=True, text=True).stdout
    if '--raw' in sys.argv: return t
    regs = {}; out = []; pc = a-4
    for ln in t.splitlines():
        mm = re.match(r'^\s+([a-z][\w.]*)\s*(.*)$', ln)
        if not mm or 'file format' in ln: continue
        pc += 4; op, ar = mm.groups(); note = ''; ar = re.split('//|[;<]', ar)[0].strip()
        h = re.search(r'0x([0-9a-f]+)$', ar)
        if op == 'adrp':
            r, v = re.match(r'(\w+), (0x[0-9a-f]+)', ar).groups(); regs[r] = int(v, 16)
        elif op in ('ldr', 'add') and (x := re.match(r'(\w+), \[?(\w+)(?:, #(0x[0-9a-f]+|\d+))?\]?$', ar)) and x[2] in regs:
            v = regs[x[2]]+int(x[3] or '0', 0)
            if op == 'ldr':
                g = b.q(v); note = usage(v) or (usage(g) if g else None) or ''
                if not note and x[1][0] in 'ds' and b.off(v): note = 'const %r' % struct.unpack_from('<d' if x[1][0] == 'd' else '<f', b.d, b.off(v))
                if x[1] in regs and x[1] != x[2]: regs.pop(x[1])
                if g and v in b.rel and not usage(v): regs[x[1]] = g
            else:
                note = usage(v) or ''; regs[x[1]] = v
        elif op in ('bl', 'b') and h: note = addr.get(int(h[1], 16), '')
        out.append(f'{pc:08x}  {op:6s} {ar:44s} {"; "+note if note else ""}')
    return '\n'.join(out)
if __name__ == '__main__':
    quiet = '--sig' in sys.argv; brief = '--brief' in sys.argv
    for pat in [x for x in sys.argv[5:] if not x.startswith('--')]:
        if pat.startswith('class:'):
            for i in range(NT):
                if re.search(pat[6:], cname(i)):
                    print(f'\nclass {cname(i)}'); [print('  +%#x %s %s %s%s' % f) for f in fields(i)]
            continue
        for mi, (n, a) in meth.items():
            if re.search(pat, n):
                print(f'\n### {n}  {sig(mi)}  @{a or 0:#x}')
                if a and not quiet:
                    t = dis(a)
                    print('\n'.join(l for l in t.splitlines() if '; ' in l) if brief else t)
