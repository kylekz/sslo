"""Lists every method that directly calls the methods matching a regex. Run through callers.sh."""
import array
import bisect
import os
import pickle
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from il2cpp import Bin

binary = Bin(sys.argv[2], sys.argv[3])
methods, names = pickle.load(open(sys.argv[1], "rb"))
targets = {addr: name for name, addr in methods.values() if addr and re.search(sys.argv[4], name)}
starts = sorted(names)
found = set()
for va, offset, size, _, executable in binary.segs:
    if not executable:
        continue
    code = array.array("I", binary.d[offset : offset + size // 4 * 4])
    for index, word in enumerate(code):
        # B and BL share an encoding apart from the top bit, and tail calls use B
        if word & 0x7C000000 == 0x14000000:
            delta = word & 0x3FFFFFF
            pc = va + index * 4
            target = pc + ((delta - 0x4000000 if delta & 0x2000000 else delta) << 2)
            if target in targets:
                caller = names[starts[bisect.bisect_right(starts, pc) - 1]]
                if caller != targets[target]:
                    found.add((targets[target], caller))
for target, caller in sorted(found):
    print(f"{target}  <-  {caller}")
