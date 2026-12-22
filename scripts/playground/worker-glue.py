"""Install the secondary module in each pthread before it enters its event loop."""
from pathlib import Path
import sys

glue = Path(sys.argv[1]).read_text()
patches = {
    'cmd:1,handlers,wasmMemory,wasmModule,workerID:':
        'cmd:1,handlers,wasmMemory,wasmModule,api:Module.api,workerID:',
    'wasmModule=msgData.wasmModule;createWasm();':
        'wasmModule=msgData.wasmModule;Module.api=msgData.api;createWasm();',
    'function receiveInstance(instance,module){wasmExports=':
        'function receiveInstance(instance,module){'
        'if(ENVIRONMENT_IS_PTHREAD){importScripts("worker-api.js");'
        'self.installWorkerAPI(instance.exports,Module.api);}'
        'wasmExports=',
}
for before, after in patches.items():
    if glue.count(before) != 1:
        raise ValueError("Unexpected SDK glue at " + before)
    glue = glue.replace(before, after)
(Path(__file__).resolve().parents[2] / 'playground/eve.js').write_text(glue)
