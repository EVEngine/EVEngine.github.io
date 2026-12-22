"""Package WASM for static hosting. Input files live outside the Pages tree."""
from pathlib import Path
import gzip
import hashlib
import json
import sys

out = Path(__file__).resolve().parents[1] / 'playground'
parts = {}
for path in map(Path, sys.argv[1:]):
    data = gzip.compress(path.read_bytes(), compresslevel=6, mtime=0)
    name = path.stem + '-' + hashlib.sha256(data).hexdigest()[:16] + '.bin'
    (out / name).write_bytes(data)
    parts[path.stem] = dict(file=name, size=len(data), raw=path.stat().st_size)
    print(name, len(data))
(out / 'parts.js').write_text('const runtimeParts = ' + json.dumps(parts, indent=2) + ';\n')
