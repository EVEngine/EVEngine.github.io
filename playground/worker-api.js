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
    if (Atomics.compareExchange(api.ready, 0, 0, 2) === 0) Atomics.notify(api.ready, 0);
    if (Atomics.wait(api.ready, 0, 2, 90000) === 'timed-out' ||
        Atomics.load(api.ready, 0) !== 1) throw Error('API download failed');
    const module = new WebAssembly.Module(new Uint8Array(api.bytes));
    new WebAssembly.Instance(module, imports);
  }
  new WebAssembly.Instance(api.dispatch, {primary, env: {install}});
};
