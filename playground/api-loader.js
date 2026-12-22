importScripts('compile.js');

// Shared state: 0 idle, 2 requested, 1 bytes ready, -1 failed.
// Only this dedicated worker blocks here. The editor stays responsive.
self.onmessage = async ({data: {part, bytes, ready}}) => {
  Atomics.wait(ready, 0, 0);
  try {
    let previous = -1;
    const module = await compilePart(part, (loaded, total) => {
      const percent = Math.floor(100 * loaded / total);
      if (previous !== percent) postMessage({percent});
      previous = percent;
    }, bytes);
    Atomics.store(ready, 0, 1);
    Atomics.notify(ready, 0);
    postMessage({module});
  } catch (error) {
    Atomics.store(ready, 0, -1);
    Atomics.notify(ready, 0);
    postMessage({error: error.message});
  }
};
