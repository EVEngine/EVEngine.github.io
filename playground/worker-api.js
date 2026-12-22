// A worker inside a native wait cannot process postMessage until the job ends.
// Its table therefore starts with typed forwarding functions, backed by the
// same downloaded bytes as the main thread. Each worker links at most once.
self.installWorkerAPI = function (primary, api) {
  const imports = {primary};
  if (api.extra) {
    new WebAssembly.Instance(api.extra, imports);
    return;
  }
  function install() {
    if (Atomics.load(api.ready, 0) !== 1) throw Error('API not ready');
    const module = new WebAssembly.Module(new Uint8Array(api.bytes));
    new WebAssembly.Instance(module, imports);
  }
  new WebAssembly.Instance(api.dispatch, {primary, env: {install}});
};
