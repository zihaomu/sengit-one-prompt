# Two W7900Ds · DeepSeek V4.1 Flash 1214 · 1M

[中文复现说明](#中文复现说明) · [Game](https://zihaomu.github.io/sengit-one-prompt/play/) · [Run data](../run.json) · [Original prompt](../prompt.zh.txt)

This recipe recreates the inference setup used to build SENGIT. Playing or building the game only requires the [browser or Node setup](../../README.md). The launch scripts are a portable reconstruction. The patch and engine settings come from the actual run. We verified the three patched source hashes against the inference host and checked the configuration offline. The full download, clean HIP rebuild and game generation have not been repeated for this release.

## Machine and measured footprint

| Resource | Host or setting | What the run used |
|---|---|---|
| GPU | AMD Radeon PRO W7900D, gfx1100, 48 GB each | Two devices on the same NUMA node, TP2. Post-run device snapshots showed 46.72 and 46.72 GiB used, including driver allocations. |
| CPU | 2 × AMD EPYC 9334, 64 cores total | 16 engine threads. CPU affinity and preferred memory node match the GPUs. |
| System memory | 512 GiB installed, swap off | Engine high-water RSS 130.60 GiB. Allow extra RAM for mapped files, page cache, the OS and tooling. This recipe retains the original launcher's 210 GiB **available** memory check for dynamic caching. |
| NVMe | Model files on one ext4 filesystem | 343.70 GiB runnable pack, 350.82 GiB with the download tree, counting hard links once. Budget **450 GiB free** for the clean workflow, more for duplicate downloads or copies. |
| Software | Ubuntu 24.04.4, kernel 6.8, ROCm 7.2.4, Python 3.12.3 | [Project Maya v1.2.21](https://github.com/mw00/project-maya/releases/tag/v1.2.21), [local TP2 changes](tp2.patch), [DeepSeek Harness](https://deepseek-harness.github.io/deepseek-harness/en/guide/providers) desktop 0.3.0-rc.1 on macOS |

These observations describe one machine. A different CPU, card variant, driver, memory topology or background load can change both fit and throughput. The numbers do not establish minimum hardware.

## 1. Build the patched engine

The [patch](tp2.patch) targets this mixed-width EXL3 layout on **two gfx1100 cards**. It splits expert matrices across ranks, adds missing bit-width cases, stages long prefills and enables a per-layout expert cache. With `JAY_CACHE_PCT=70`, recent experts get 70% of the expert VRAM budget. This fraction applies after other allocations. `JAY_PREFETCH=1` enables prefetch. The pinned upstream commit alone lacks this placement path.

On the Linux machine, install the ROCm 7.2.4 development environment under `/opt/rocm` and make sure your account can access both GPUs. You also need Git, Python 3.12 with venv, a C++ build toolchain, make, numactl and common Linux build headers. Use a new scratch directory on the same NVMe filesystem for source, weights and the pack. Run these commands from this repository's root.

```bash
export WORK="$HOME/sengit-inference"
rocm-smi --showproductname --showmeminfo vram
numactl --hardware
for node in /sys/class/drm/card*/device/numa_node; do echo "$node $(cat "$node")"; done
grep MemAvailable /proc/meminfo
df -h "$HOME"
bash experiment/maya/build.sh
export LD_LIBRARY_PATH="/opt/rocm/lib:${LD_LIBRARY_PATH:-}"
HIP_VISIBLE_DEVICES=0 "$WORK/maya/build-hip/exl3_test"
HIP_VISIBLE_DEVICES=1 "$WORK/maya/build-hip/exl3_test"
```

The examples assume two idle GPUs with HIP indices 0 and 1 on NUMA node 0. Check PCI bus IDs, HIP enumeration and the OS topology before selecting them. Use the pair and node assigned to you. On a shared host reserve those GPUs first. The scripts do not acquire scheduler leases. The build script checks [post-patch hashes](patched.sha256) and fetches the llama.cpp revision pinned by Maya.

## 2. Download and pack

| Pinned source | Selected files | Size |
|---|---|---:|
| [jayleaton EXL3 2.25 bpw](https://huggingface.co/jayleaton/DeepSeek-V4.1-Flash-1214-EXL3-2.25bpw/tree/41c972505348cffc34892f03d19af5aa9225d496) | 40 layers, native and head/MTP tensors, tokenizer and metadata | 154.55 GiB |
| [DeepSeek 1214](https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash-1214/tree/1589ebaad349c28fa53ee02584ff0b48c1728522) | Engram shards 47 and 48 only | 189.13 GiB |

Review the model licenses at the sources. [weights.json](weights.json) pins both revisions, file sizes and digests. The EXL3 download alone is incomplete. The two Engram shards account for more than half of the disk budget.

```bash
py="$WORK/maya/.venv/bin/python"
"$py" experiment/maya/pack.py
# The next command downloads about 344 GiB, verifies it, then creates the pack.
HF_HOME="$WORK/hf-cache" "$py" experiment/maya/pack.py --download
du -sh "$WORK"/{raw,run}
```

The packer hard-links the large immutable tensors and copies `head-mtp.safetensors` before reordering it. It checks the draft tensors and seeds the expert profile. Keep both directories on one filesystem and never edit linked shards in place. A partial download can be resumed. If packing fails after `run/` is created, investigate the error and move that directory aside before a retry.

## 3. Serve with a 1,048,576-token limit

```bash
"$py" experiment/maya/serve.py --gpus 0,1
"$py" experiment/maya/serve.py --gpus 0,1 --numa 0 --start
```

The first command prints the configuration. The second prompts for a new random local service key via hidden input and starts the service on loopback. Store that key privately and provide it to Harness. Keep it out of shell history, commits and logs. Wait for the ready line with `context 1048576 tokens`. Check `$WORK/engine.log` if startup fails. The API binds to `127.0.0.1:8152`. For a client on another machine, forward it over an authorized SSH connection.

```bash
ssh -N -L 127.0.0.1:8152:127.0.0.1:8152 your-inference-host
```

The [launcher](serve.py) sets `--tp 2 --max-context 1048576 --prefill-chunk 8192 --reserve-mib 1536 --mmap-experts off --cpu-threads 16 --dspark on --vision off`. Sampling in the server config was temperature 1.0 and top-p 1.0. DSH can supply per-request values. The game itself contains no model endpoint or secret.

## 4. Connect Harness and pass the brief

In [DeepSeek Harness → Models → Custom model API](https://deepseek-harness.github.io/deepseek-harness/en/guide/providers), enter these values. The alias is a new local name. Use the key just created on the server.

| Field | Value |
|---|---|
| Provider ID | `sengit-maya` |
| Protocol | OpenAI Chat Completions (`openai-completions`) |
| Base URL | `http://127.0.0.1:8152/v1` |
| Model ID | `deepseek-v4.1-flash-1214` |
| Context window | `1048576` |
| Max output | `131072`, subject to remaining context |
| Input and reasoning | Text only, high reasoning effort |
| Compatibility if exposed | `maxTokensField=max_tokens`, `supportsDeveloperRole=false`, `supportsStore=false`, `supportsReasoningEffort=true`, `supportsUsageInStreaming=true`, `thinkingFormat=openai` |

Select the new model in a fresh, empty workspace. Use Node, npm and a WebGL-capable browser on the agent host. The original run used workspace-scoped edits and approval prompts. Allow the tools and asset downloads your environment permits. Paste the [single Chinese design brief](../prompt.zh.txt) once. Keep the same session if an interruption requires resuming. Avoid adding the existing game source if testing the one-brief setup. This process is stochastic. Use the [published source](../../game) for the exact playable artifact.

## 中文复现说明

1. 双卡推理与游戏运行分开。服务器负责模型推理，Mac 上的 DSH 执行命令、编辑文件、调用浏览器测试。玩游戏只需浏览器。
2. 在 Linux 服务器上选同一 NUMA 节点的两张空闲 W7900D。实机为双路 EPYC 9334、512 GiB RAM，模型引擎常驻内存峰值约 130.6 GiB。启动脚本为动态专家缓存预留余量，检查启动前可用主存是否至少为 210 GiB。这是本次运行配置的检查值，尚未测试最低内存需求。
3. 在同一 NVMe 文件系统上准备约 450 GiB 可用空间，设置 `WORK` 后按上文第 1 节编译，逐卡运行 `exl3_test`。两张卡编号与 NUMA 节点按实机替换。公开补丁只适用于这套混合位宽、双卡 TP2 路径。
4. 第 2 节的 `--download` 会下载约 344 GiB 数据，其中官方第 47、48 分片约 189 GiB。脚本使用硬链接复用大文件，只为需要重排的 MTP 权重保留单独副本。下载和运行目录去重后实测约 351 GiB。
5. 按第 3 节使用 `--start` 启动本地服务，输入独立随机口令。在日志确认 `1048576` 后，用 SSH 转发给 Mac。第 4 节的 DSH 配置也要填 `1048576`。只改客户端不能扩大引擎容量。输出上限设为 131072，实际输出还受剩余上下文限制。
6. 在空项目里选择这个模型，提交一次[原始提示词](../prompt.zh.txt)。如有中断，在同一会话恢复。原实验从第 35 条主代理回复起启用了 1M，此处为了便于复现，从启动就设为 1M。推理结果、下载的素材与具体实现会随环境变化。
7. 本仓库核对过补丁产物、权重清单与启动参数。便携脚本尚未在第二台干净服务器上从头跑完。实际使用前，请检查本机 GPU、驱动、空闲内存和磁盘容量。
