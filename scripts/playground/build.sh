#!/usr/bin/env bash
# Usage: build.sh path/to/eve-sdk/webgpu/bin
set -eu
here=$(cd "$(dirname "$0")" && pwd)
sdk=${1:?pass the extracted SDK bin directory}
tmp=$(mktemp -d)
echo "dfae7aa055e7b91768ea402edb46e02924a2138ad222543aa376dafa20be2a9b  $sdk/eve.wasm" | sha256sum -c -
gzip -dc "$here/start.profile.gz" > "$tmp/start.profile"
wasm-split --split --all-features --disable-compact-imports --disable-custom-descriptors \
  "$sdk/eve.wasm" --profile="$tmp/start.profile" --no-placeholders \
  -o1 "$tmp/core.wasm" -o2 "$tmp/extra.wasm"
python3 "$here/worker-glue.py" "$sdk/eve.js"
python3 "$here/dispatch.py" "$tmp/extra.wasm" "$tmp/dispatch.wasm"
python3 "$here/../pack-wasm.py" "$tmp/core.wasm" "$tmp/extra.wasm" "$tmp/dispatch.wasm"
cp "$sdk/eve.data" "$sdk/game-shell/main.nut" "$here/../../playground/"
