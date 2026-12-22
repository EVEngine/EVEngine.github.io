// Keep compressed bytes in Cache Storage. GitHub Pages cannot set Content-Encoding.
const loading = document.getElementById('loading');
const message = document.getElementById('status');
const bar = document.createElement('progress');
loading.append(bar);
document.getElementById('stagePane').append(loading);
const editor = document.getElementById('code');
let edited = false;
editor.addEventListener('input', () => { edited = true; });
function savedScript() {
  try { return localStorage.getItem('eve.playground.main.nut'); } catch { return null; }
}
const draftKey = 'eve.retry.draft';
function retryRuntime(fullMode) {
  try { sessionStorage.setItem(draftKey, editor.value); } catch {}
  if (fullMode) location.replace('./eve.html?full');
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

async function compilePart(part, label) {
  const {file, size} = part;
  let cache;
  try { cache = await caches.open('eve-wasm-v1'); } catch {}
  const hit = await cache?.match(file).catch(() => null);
  const response = hit || await fetch(file);
  if (!response.ok) throw Error(file + ' HTTP ' + response.status);
  const copy = !hit && cache ? response.clone() : null;
  let loaded = 0;
  bar.max = size;
  bar.value = 0;
  const progress = new TransformStream({
    transform(bytes, controller) {
      loaded += bytes.length;
      bar.value = loaded;
      message.textContent = label + (hit ? ' · 缓存 ' : ' · ') + Math.floor(100 * loaded / size) + '%';
      controller.enqueue(bytes);
    }
  });
  let body = response.body.pipeThrough(progress).pipeThrough(new DecompressionStream('gzip'));
  if (part === runtimeParts.extra && Module.api.bytes) {
    const bytes = Module.api.bytes;
    if (bytes.growable) bytes.grow(part.raw);
    const target = new Uint8Array(bytes);
    let offset = 0;
    body = body.pipeThrough(new TransformStream({
      transform(chunk, controller) {
        target.set(chunk, offset);
        offset += chunk.length;
        controller.enqueue(chunk);
      },
      flush() {
        if (offset !== part.raw) throw Error('Incomplete API module');
      }
    }));
  }
  try {
    const module = await WebAssembly.compileStreaming(new Response(body, {
      headers: {'Content-Type': 'application/wasm'}
    }));
    if (copy) await cache.put(file, copy).catch(console.warn);
    message.textContent = '正在初始化… / Initializing…';
    return module;
  } catch (error) {
    await cache?.delete(file).catch(console.warn);
    throw error;
  }
}
let primary;
let extension;
let full = false;
async function expand() {
  if (full) return;
  if (!extension) {
    loading.style.display = 'flex';
    extension = compilePart(runtimeParts.extra, '完整 API').then(async module => {
      await WebAssembly.instantiate(module, {primary: primary.exports});
      Module.api.extra = module;
      if (Module.api.ready) Atomics.store(Module.api.ready, 0, 1);
      full = true;
      loading.style.display = 'none';
    });
  }
  return extension;
}
async function ensureAPI() {
  try {
    await expand();
    return true;
  } catch (error) {
    failed(error);
    return false;
  }
}

Module.instantiateWasm = async (imports, receive) => {
  try {
    if (!crossOriginIsolated) {
      location.replace('./');
      return;
    }
    const core = await compilePart(runtimeParts.core, 'EVEngine');
    primary = await WebAssembly.instantiate(core, imports);
    const size = runtimeParts.extra.raw;
    if (savedScript() || location.search === '?full') {
      Module.api = {};
      await expand();
    } else {
      Module.api = {
        ready: new Int32Array(new SharedArrayBuffer(4)),
        bytes: SharedArrayBuffer.prototype.grow
          ? new SharedArrayBuffer(0, {maxByteLength: size})
          : new SharedArrayBuffer(size)
      };
      Module.api.dispatch = await compilePart(runtimeParts.dispatch, '线程 / Workers');
    }
    receive(primary, core);
  } catch (error) { failed(error); }
};
