"""Build typed lazy table entries for pthreads blocked in native waits.

Binaryen emits active function-index segments in the secondary module.
Each slot gets a same-signature trampoline that installs the secondary
module, then calls the now-populated slot with its original arguments.
Reject unsupported layouts rather than guessing their meaning.
"""
from io import BytesIO
from pathlib import Path
import sys


def leb(n):
    if n < 128:
        return bytes([n])
    return bytes([128 | (n & 127)]) + leb(n >> 7)


def read(f):
    n = 0
    for shift in range(0, 35, 7):
        b = f.read(1)[0]
        n |= (b & 127) << shift
        if b < 128:
            return n
    raise ValueError('bad LEB')


def vector(items):
    return leb(len(items)) + b''.join(items)


def section(id, payload):
    return bytes([id]) + leb(len(payload)) + payload


source = BytesIO(Path(sys.argv[1]).read_bytes())
header = source.read(8)
sections = {}
while tag := source.read(1):
    sections[tag[0]] = source.read(read(source))

types = BytesIO(sections[1])
signatures = []
for _ in range(read(types)):
    assert types.read(1) == b'\x60'
    params = types.read(read(types))
    results = types.read(read(types))
    signatures.append((len(params), len(results)))

imports = BytesIO(sections[2])
functions = []
table = None
for _ in range(read(imports)):
    namespace = imports.read(read(imports))
    name = imports.read(read(imports))
    kind = read(imports)
    if kind == 0:
        functions.append(read(imports))
    elif kind in (1, 2):
        if kind == 1:
            assert imports.read(1) == b'\x70' and table is None
            table = name
        flags = read(imports)
        read(imports)
        if flags & 1:
            read(imports)
    else:
        assert kind == 3
        imports.read(2)
assert table == b'__indirect_function_table'
defs = BytesIO(sections[3])
functions.extend(read(defs) for _ in range(read(defs)))

segments = BytesIO(sections[9])
elems, bodies, indices = [], [], []
for _ in range(read(segments)):
    start = segments.tell()
    assert segments.read(2) == b'\x00\x41'
    slot = read(segments)
    assert segments.read(1) == b'\x0b'
    prefix = sections[9][start:segments.tell()]
    refs = []
    for i in range(read(segments)):
        sig = functions[read(segments)]
        refs.append(leb(1 + len(bodies)))
        indices.append(leb(sig))
        # No locals. Call install(), forward parameters, call_indirect.
        body = b'\x00\x10\x00'
        body += b''.join(b'\x20' + leb(j) for j in range(signatures[sig][0]))
        offset = leb(slot + i)
        if offset[-1] & 64:
            offset = offset[:-1] + bytes([offset[-1] | 128, 0])
        body += b'\x41' + offset + b'\x11' + leb(sig) + b'\x00\x0b'
        bodies.append(leb(len(body)) + body)
    elems.append(prefix + vector(refs))

bindings = [b'\x03env\x07install\x00' + leb(signatures.index((0, 0))),
            b'\x07primary' + leb(len(table)) + table + b'\x01\x70\x00\x00']
out = (header + section(1, sections[1]) + section(2, vector(bindings)) +
       section(3, vector(indices)) + section(9, vector(elems)) +
       section(10, vector(bodies)))
Path(sys.argv[2]).write_bytes(out)
