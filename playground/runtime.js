// Keep compressed bytes in Cache Storage. GitHub Pages cannot set Content-Encoding.
const loading = document.getElementById('loading');
const message = document.getElementById('status');
const bar = document.createElement('progress');
loading.append(bar);
document.getElementById('stagePane').append(loading);
const editor = document.getElementById('code');
let edited = false;
editor.addEventListener('input', event => {
  edited = true;
  if (event.isTrusted) warmAPI();
});
function savedScript() {
  try { return localStorage.getItem('eve.playground.main.nut'); } catch { return null; }
}
// Avoid repeating a failed preview on this browser for the same runtime.
const modeKey = 'eve.full.' + runtimeParts.core.file;
function preferFull() {
  if (location.search === '?full' || savedScript()) return true;
  try { return localStorage.getItem(modeKey) === '1'; } catch { return false; }
}
const draftKey = 'eve.retry.draft';
function retryRuntime(fullMode) {
  try { sessionStorage.setItem(draftKey, editor.value); } catch {}
  if (fullMode) {
    try { localStorage.setItem(modeKey, '1'); } catch {}
    location.replace('./eve.html?full');
  }
  else location.reload();
}
async function preview() {
  let draft;
  try {
    draft = sessionStorage.getItem(draftKey);
    sessionStorage.removeItem(draftKey);
  } catch {}
  if (draft != null) {
    editor.value = draft;
    editor.dispatchEvent(new Event('input'));
    return;
  }
  const source = savedScript() || await (await fetch('main.nut')).text();
  if (!edited && !editor.value) {
    editor.value = source;
    editor.dispatchEvent(new Event('input'));
  }
}
preview().catch(console.warn);

function failed(error) {
  console.error(error);
  loading.style.display = 'flex';
  loading.classList.add('failed');
  loading.querySelector('.spinner').hidden = bar.hidden = true;
  message.textContent = '加载失败 / Loading failed';
  const retry = document.createElement('button');
  retry.className = 'btn';
  retry.textContent = '重试 / Retry';
  retry.onclick = () => retryRuntime(false);
  loading.append(retry);
}

const apiStatus = document.getElementById('apiStatus');
let primary;
let extension;
let warming = false;
function warmAPI() {
  warming = true;
  if (primary && Module.api.dispatch) expand().catch(() => {});
}

// A native pthread can request code even when the UI thread is waiting for
// that pthread. The independent loader must be listening before engine startup.
function startLoader() {
  const loader = new Worker('api-loader.js');
  const {bytes, ready} = Module.api;
  extension = new Promise((resolve, reject) => {
    function fail(error) {
      loader.terminate();
      Atomics.store(ready, 0, -1);
      Atomics.notify(ready, 0);
      apiStatus.textContent = '加载失败，请再次应用';
      extension = null;
      reject(error);
    }
    loader.onerror = fail;
    loader.onmessage = async ({data}) => {
      if (data.error) return fail(Error(data.error));
      if (!data.module) {
        apiStatus.textContent = '脚本 API ' + data.percent + '%';
        return;
      }
      loader.terminate();
      try {
        await WebAssembly.instantiate(data.module, {primary: primary.exports});
        Module.api.extra = data.module;
        apiStatus.textContent = '脚本 API 已就绪';
        resolve();
      } catch (error) { fail(error); }
    };
    loader.postMessage({part: runtimeParts.extra, bytes, ready});
  });
  extension.catch(console.error);
}
function expand() {
  if (Module.api.extra) return Promise.resolve();
  if (!extension) {
    Atomics.store(Module.api.ready, 0, 0);
    startLoader();
  }
  const {ready} = Module.api;
  if (Atomics.compareExchange(ready, 0, 0, 2) === 0) {
    apiStatus.textContent = '正在准备脚本 API…';
    Atomics.notify(ready, 0);
  }
  return extension;
}
async function ensureAPI() {
  try {
    await expand();
    return true;
  } catch {
    return false;
  }
}

Module.instantiateWasm = async (imports, receive) => {
  try {
    if (!crossOriginIsolated) {
      location.replace('./' + location.search);
      return;
    }
    const complete = preferFull();
    const second = complete ? runtimeParts.extra : runtimeParts.dispatch;
    Module.api = {};
    bar.max = runtimeParts.core.size + second.size;
    const totals = [0, 0];
    const meter = i => loaded => {
      totals[i] = loaded;
      bar.value = totals[0] + totals[1];
      message.textContent = bar.value === bar.max
        ? '正在初始化引擎…' : 'EVEngine ' + Math.floor(100 * bar.value / bar.max) + '%';
    };
    const [[core, instance], other] = await Promise.all([
      compilePart(runtimeParts.core, meter(0)).then(async mod =>
        [mod, await WebAssembly.instantiate(mod, imports)]),
      compilePart(second, meter(1))
    ]);
    primary = instance;
    if (complete) {
      await WebAssembly.instantiate(other, {primary: primary.exports});
      Module.api.extra = other;
      apiStatus.textContent = '脚本 API 已就绪';
    } else {
      const size = runtimeParts.extra.raw;
      Module.api = {
        dispatch: other,
        ready: new Int32Array(new SharedArrayBuffer(4)),
        bytes: SharedArrayBuffer.prototype.grow
          ? new SharedArrayBuffer(0, {maxByteLength: size})
          : new SharedArrayBuffer(size)
      };
      startLoader();
    }
    receive(primary, core);
    if (warming) warmAPI();
  } catch (error) { failed(error); }
};
