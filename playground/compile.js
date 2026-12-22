async function compilePart(part, progress, bytes) {
  const {file, size} = part;
  let cache;
  try { cache = await caches.open('eve-wasm-v1'); } catch {}
  const hit = await cache?.match(file).catch(() => null);
  const response = hit || await fetch(file);
  if (!response.ok) throw Error(file + ' HTTP ' + response.status);
  const copy = !hit && cache ? response.clone() : null;
  let loaded = 0;
  const meter = new TransformStream({
    transform(bytes, controller) {
      loaded += bytes.length;
      progress(loaded, size, !!hit);
      controller.enqueue(bytes);
    }
  });
  let body = response.body.pipeThrough(meter).pipeThrough(new DecompressionStream('gzip'));
  if (bytes) {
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
    return module;
  } catch (error) {
    await cache?.delete(file).catch(console.warn);
    throw error;
  }
}
