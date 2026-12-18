#!/usr/bin/env bash
# Run from the release tree. Work only in a separate, user-specified directory.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
: "${WORK:?Set WORK to a dedicated directory on your NVMe}"
mkdir -p "$WORK"
cd "$WORK"
export PATH="/opt/rocm/bin:$PATH"
export LD_LIBRARY_PATH="/opt/rocm/lib:${LD_LIBRARY_PATH:-}"
test -x /opt/rocm/llvm/bin/clang++ || { echo "Install ROCm + HIP development files first." >&2; exit 1; }
fetch_source() {
  local url=$1 target=$2 ref=$3
  if [[ ! -d "$target" ]]; then
    git init -q "$target"
    git -C "$target" fetch --depth 1 "$url" "$ref"
    git -C "$target" checkout --detach FETCH_HEAD
  fi
  [[ $(git -C "$target" rev-parse HEAD) == "$ref" ]] || { echo "Unexpected checkout in $target" >&2; exit 1; }
}
fetch_source https://github.com/mw00/project-maya.git maya e625ac9a3438a1bc647d616028f574f738eb926e
cd maya
fetch_source https://github.com/ggml-org/llama.cpp.git third_party/llama.cpp 3cf03257f219afbe7334045ff7c6a06ac68c627d
if git apply --check -q "$here/tp2.patch" 2>/dev/null; then
  git apply "$here/tp2.patch"
fi
sha256sum -c "$here/patched.sha256"
python3 -m venv .venv
export PATH="$PWD/.venv/bin:$PATH"
python -m pip install numpy jinja2 regex pyyaml tqdm requests cmake ninja pillow psutil \
  'jsonschema>=4.18,<5' tokenizers 'huggingface_hub>=1,<2'
cmake -S . -B build-hip -DCMAKE_BUILD_TYPE=Release \
  -DMAYA_ENABLE_HIP=ON -DMAYA_ENABLE_CUDA=OFF -DMAYA_PREFILL_MMQ=ON \
  -DMAYA_NATIVE_EXPERTS=ON -DMAYA_BUILD_TESTS=ON -DCMAKE_HIP_ARCHITECTURES=gfx1100 \
  -DQ4_HIP_ARCHITECTURES=gfx1100 -DCMAKE_HIP_COMPILER=/opt/rocm/llvm/bin/clang++ \
  -DCMAKE_PREFIX_PATH=/opt/rocm -DMAYA_GGML_DIR="$PWD/third_party/llama.cpp"
cmake --build build-hip --target exl3_test maya-ds4 -j "${JOBS:-12}"
