# SENGIT — Jakarta Rush

**One Chinese design brief. Two Radeon PRO W7900Ds. A playable 3D street racer.**

[Play now](https://zihaomu.github.io/sengit-one-prompt/play/) · [Interactive run report](https://zihaomu.github.io/sengit-one-prompt/?lang=en) · [中文说明](README.zh-CN.md) · [Original prompt](experiment/prompt.zh.txt) · [Reproduce the inference setup](experiment/maya/)

[![SENGIT — Jakarta Rush project homepage with a dusk street race in South Jakarta](site/media/sengit-preview.png)](https://zihaomu.github.io/sengit-one-prompt/play/)

I asked a locally hosted **DeepSeek V4.1 Flash 1214** to build an original Three.js racer set in Indonesian rush-hour traffic. DeepSeek Harness edited files, sourced openly licensed assets, ran tests and iterated on the implementation. The result is a two-lap race through a fictional South Jakarta circuit, with five rivals, traffic, drift, nitro, car damage and a livery editor.

**What “one prompt” means here.** After a greeting I submitted one [game brief in Chinese](experiment/prompt.zh.txt). I issued three `resume` messages and one `continue` after interruptions, without adding design feedback. One run stopped manually, one hit an output limit and two ended with connection errors. The agent used tools and one subagent throughout development. The original brief explicitly requested testing and repairs. The [original-game tag](https://github.com/zihaomu/sengit-one-prompt/tree/original-game/game) preserves the generated game source with license notices. [Publication changes](https://github.com/zihaomu/sengit-one-prompt/compare/original-game...main) include hosting under a subpath, bundling the three city props as GLBs to reduce requests, escaping user text, updating development dependencies, test portability and credit links.

## Take a lap

Open [the game](https://zihaomu.github.io/sengit-one-prompt/play/) in a WebGL 2 browser. Press **Enter** or **MULAI BALAP**. Use **W/S** for throttle and brake, **A/D** to steer, **Space** to drift, **Shift** for nitro, **Esc** to pause and **R** to restart. Touch controls appear on phones. The UI is in Indonesian. The game runs entirely in the browser after loading its assets, without an inference service.

[28-second gameplay clip](https://zihaomu.github.io/sengit-one-prompt/media/sengit.mp4) · [Drift](site/media/drift.jpg) · [Finish](site/media/results.jpg) · [Game manual (Bahasa Indonesia)](game/README.md)

To run locally with Node.js 24+ and npm, from the repository root run

```bash
cd game
npm ci --ignore-scripts
npm run dev
```

Open http://127.0.0.1:5173/. In a second terminal, in `game/`, run `npm run sim` for the physics checks. With Chrome installed, `npm test` exercises startup and controls, and `npm run playtest` runs the default two laps using the test driver. Set `CHROME_PATH` outside macOS and `SENGIT_URL` to target a different server. Tests write local screenshots to the ignored `game/tests/screens/` directory.

For the complete Pages preview, run these commands from the repository root after installing game dependencies.

```bash
npm --prefix game run build
node scripts/site.mjs
npm --prefix game run preview -- --outDir ../_site
```

Open http://127.0.0.1:4180/sengit-one-prompt/. The production workflow publishes only this static artifact.

## How the model fit

| Layer | Configuration used |
|---|---|
| GPU | 2 × AMD Radeon PRO W7900D, 48 GB per card, HIP, tensor parallelism 2 |
| CPU and host memory | Dual EPYC 9334, 16 inference threads, 512 GiB host class, 130.6 GiB engine peak RSS |
| NVMe | 350.82 GiB for downloads and packed weights with hard links counted once |
| Weights | [jayleaton EXL3 2.25 bpw](https://huggingface.co/jayleaton/DeepSeek-V4.1-Flash-1214-EXL3-2.25bpw) plus [DeepSeek Engram shards 47 and 48](https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash-1214) |
| Inference | [Project Maya v1.2.21](https://github.com/mw00/project-maya/releases/tag/v1.2.21) with our [experimental TP2 patch](experiment/maya/tp2.patch), DSpark, dynamic expert caching, ROCm 7.2.4 |
| Agent | [DeepSeek Harness](https://deepseek-harness.github.io/deepseek-harness/en/guide/providers), Chat Completions, text only, high reasoning effort |

[**Build, pack and launch on two cards →**](experiment/maya/README.md) The recipe includes pinned upstream commits, the patch, all 44 tensor shard hashes, a packer and a loopback launcher. The model weights stay with their publishers. The clean-room GPU deployment has not been repeated since packaging these scripts.

## Did the 1M window matter?

The first 34 main-agent replies ran with a 262,144-token server limit. From reply 35 the server allowed **1,048,576**. Reply 74 was the first whose input exceeded the earlier limit, at **267,154** tokens. The last input reached **589,903**. The [interactive chart](https://zihaomu.github.io/sengit-one-prompt/?lang=en#run) shows each input against the active limit. This run alone cannot tell us how well automatic compaction would have worked with a smaller window.

| Scope | Cache reads | Fresh input | Output | Total | Tool calls |
|---|---:|---:|---:|---:|---:|
| Main agent | 61,352,062 | 9,400,959 | 473,184 | 71,226,205 | 225 |
| One subagent | 810,364 | 861,206 | 49,104 | 1,720,674 | 36 |
| Combined | 62,162,426 | 10,262,165 | 522,288 | **72,946,879** | **261** |

The main agent decoded **51.64 tokens/s** over 9,163.041 seconds of generation. This is a weighted rate for this workload, excluding prefill, tools, idle time and outages. Repeated reads count toward cumulative usage. The input peak counts cached and fresh tokens in one request.

[Anonymized measurements](experiment/run.json) cover 212 main replies and 34 worker replies, including the greeting. Each transcript usage tuple (cache, fresh input, output) matched a single inference timing record. Failed attempts without reported usage are excluded. The JSON contains the main input series, not raw conversations or machine logs. Rendering and model inference happened on separate machines. Browser frame rates do not benchmark these GPUs.

## Credits and licenses

Original project code is available under [ISC](LICENSE). [Game assets and software notices](game/CREDITS.md) cover Poly Haven and Kenney assets, OpenGameArt audio, Google Fonts and Three.js. “Car Tire Squeal Skid Loop” uses a recording by **audible-edge (Tom Haigh)**, looped by **qubodup** ([source](https://opengameart.org/content/car-tire-squeal-skid-loop), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)). The game changes pitch and filtering at runtime. The Maya patch and inference helper directory carry the [MIT license and upstream attribution](experiment/maya/LICENSE). See the linked model cards for weight terms. The video is a silent edit of keyboard and autopilot runs. The cover is a screenshot of the project homepage. Its background was rendered in the game with a different camera position and the HUD hidden.
