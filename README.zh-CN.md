# 一条提示词，两张 W7900D，做出一款 3D 赛车游戏

**[直接试玩](https://zihaomu.github.io/sengit-one-prompt/play/) · [实验主页](https://zihaomu.github.io/sengit-one-prompt/?lang=zh) · [28 秒实录](https://zihaomu.github.io/sengit-one-prompt/media/sengit.mp4) · [原始提示词](experiment/prompt.zh.txt) · [双卡复现指南](experiment/maya/README.md#中文复现说明) · [English](README.md)**

[![SENGIT — Jakarta Rush 项目主页，背景是雅加达黄昏街头的赛车](site/media/sengit-preview.png)](https://zihaomu.github.io/sengit-one-prompt/play/)

我给本地运行的 DeepSeek V4.1 Flash 1214 提了一次游戏需求。它通过 DeepSeek Harness 在 Mac 上写代码、搜集开放授权的素材、启动浏览器、测试和修复，最终交付了 **SENGIT — Jakarta Rush**。这是一款印尼语界面的 Three.js 街头赛车游戏。你需要在约 1.98 公里的虚构南雅加达环道上跑两圈，穿过晚高峰车流，和五名对手争夺名次。

## 一轮需求是怎么计算的

会话开头有一句问候。提交[这一条中文游戏需求](experiment/prompt.zh.txt)之后，我只发过三次 `resume` 和一次 `continue`，没有追加设计修改。一次手动停止、一次输出到达上限、两次连接错误导致任务分段执行。原提示词要求自主迭代，代理在过程中委派了一个子代理，反复运行、检查和修改游戏。

[原始游戏标签](https://github.com/zihaomu/sengit-one-prompt/tree/original-game/game)保留生成的游戏源码，并附授权说明。[公开版差异](https://github.com/zihaomu/sengit-one-prompt/compare/original-game...main)包括 Pages 子路径适配、将三个街景道具打包成 GLB 以减少网络请求、可编辑文本转义、测试移植、开发依赖更新和补全署名。复现脚本和展示网页在游戏开发结束后单独整理。

## 先玩一局

使用支持 WebGL 2 的浏览器。按 **Enter** 或点击 **MULAI BALAP** 开始。**W / S** 加速和刹车，**A / D** 转向，**空格** 漂移，**Shift** 开氮气，**Esc** 暂停，**R** 重来。移动端提供触摸按键。试玩无需下载模型或提供密钥。

要在本机运行，请安装 Node.js 24 或更新版本。在项目根目录执行以下命令后打开 http://127.0.0.1:5173/ 。

```bash
cd game
npm ci --ignore-scripts
npm run dev
```

另开终端进入 `game/`，运行 `npm run sim` 检查物理逻辑，运行 `npm test` 检查菜单与操控，运行 `npm run playtest` 让测试车手自动跑完两圈。浏览器测试需要 Chrome，非 macOS 系统请设置 `CHROME_PATH`。截图写入已忽略的 `game/tests/screens/`。

本地预览完整实验主页时，先安装游戏依赖，然后在仓库根目录执行以下命令并打开 http://127.0.0.1:4180/sengit-one-prompt/ 。

```bash
npm --prefix game run build
node scripts/site.mjs
npm --prefix game run preview -- --outDir ../_site
```

## 双卡如何放下这套权重

| 项目 | 本次配置和用量 |
|---|---|
| 显卡 | Radeon PRO W7900D 48 GB × 2，同一 NUMA 节点，TP2。服务保持加载时，每卡读数约 46.7 GiB |
| CPU | 双路 EPYC 9334，推理引擎使用 16 个线程 |
| 主存 | 512 GiB 级主机，推理进程峰值 RSS 约 130.6 GiB。动态缓存启动配置要求至少 210 GiB 可用主存 |
| 磁盘 | EXL3 约 154.55 GiB，Engram 表约 189.13 GiB。硬链接去重后整个模型目录约 350.82 GiB。建议预留 450 GiB NVMe 空间 |
| 推理后端 | ROCm 7.2.4、[Project Maya v1.2.21](https://github.com/mw00/project-maya/releases/tag/v1.2.21)、[混合位宽 TP2 补丁](experiment/maya/tp2.patch)、DSpark、按层缓存与预取 |
| DSH | 自建 OpenAI Chat Completions 兼容服务，文本输入，推理强度 high，上下文 1,048,576，单次输出上限 131,072 |

Maya 把常用专家留在显存，其余专家按需从主存调入。SSD 上存放量化模型和完整 Engram 表。仅下载 2.25 bpw 量化权重还不够，需要另取官方模型的第 47、48 分片。

详见[从编译、权重准备到 DSH 接入的完整步骤](experiment/maya/README.md)。仓库包含补丁、上游版本、44 个权重分片的校验值和启动脚本。补丁结果与实机一致，便携复现脚本尚未在另一台干净的双卡服务器上从零跑完。开源权重和素材各有自己的授权。重新执行提示词时，游戏实现与本次结果可能有差异。

## 1M 窗口实际用到了多少

主会话前 34 条回复用的是 262,144 token 窗口，第 35 条起使用 1,048,576。第 74 条的输入达到 267,154，第一次超过旧上限。最后一条达到 **589,903**，占 1M 窗口的 56.3%。[互动图表](https://zihaomu.github.io/sengit-one-prompt/?lang=zh#run)可以逐条查看。

| 范围 | 缓存读取 | 新输入 | 输出 | 累计 token | 工具调用 |
|---|---:|---:|---:|---:|---:|
| 主代理 | 61,352,062 | 9,400,959 | 473,184 | 71,226,205 | 225 |
| 子代理 | 810,364 | 861,206 | 49,104 | 1,720,674 | 36 |
| 合计 | 62,162,426 | 10,262,165 | 522,288 | **72,946,879** | **261** |

[脱敏统计](experiment/run.json)包含主会话 212 条和子代理 34 条回复，含最初问候。按缓存、新输入和输出三个计数匹配推理服务端记录，排除了没有用量的失败请求。上下文长度取单次请求的缓存和新输入之和。累计 72.95M 包含每次重复读入的历史。

主代理的 473,184 个输出 token 用了 9,163.041 秒解码，合计 **51.64 token/s**，不计预填充、工具执行和中断时间。游戏运行在浏览器所在设备，游戏帧率与服务器解码速度分别测量。

## 许可

本项目原创代码使用 [ISC](LICENSE)。[素材与署名](game/CREDITS.md)包含 Poly Haven、Kenney、OpenGameArt、字体和 Three.js。轮胎声原录音来自 audible-edge (Tom Haigh)，由 qubodup 制作循环，游戏运行时调整音高与滤波，遵循 [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)。Maya 补丁与推理辅助目录保留 [MIT 授权](experiment/maya/LICENSE)。视频由键盘实测和自动驾驶完赛片段剪成，封面采用项目主页截图，背景是隐藏 HUD 并调整镜头后的游戏画面。
