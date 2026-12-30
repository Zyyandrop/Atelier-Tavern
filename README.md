<div align="center">

# Atelier Tavern

**A local-first, zero-server narrative roleplay runtime and character authoring studio — Windows, Android APK, iOS IPA & Web (with first-class Furry ecosystem support).**

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](./LICENSE)
[![Release](https://img.shields.io/github/v/release/Zyyandrop/Atelier-Tavern?label=Release&color=5B5CE6)](https://github.com/Zyyandrop/Atelier-Tavern/releases)
[![Platform](https://img.shields.io/badge/Platform-Windows%20EXE%20%7C%20Android%20APK%20%7C%20iOS%20IPA%20%7C%20Web-111827.svg)](#installation--builds)
[![Stack](https://img.shields.io/badge/Stack-React%2019%20%C2%B7%20TypeScript%20%C2%B7%20Dexie%20%C2%B7%20Capacitor%209-0F172A.svg)](#architecture)

[English](#architecture) · [中文文档](#中文文档) · [Releases](https://github.com/Zyyandrop/Atelier-Tavern/releases) · [Feedback](https://github.com/Zyyandrop/Atelier-Tavern/issues/new/choose)

<br />

<img src="./docs/showcase/hero-showcase.png" alt="Atelier Tavern v4.0 — Four Themes Showcase (Fine Edition Light/Dark, 1999, 2077)" width="960" />

<br />

<details>
<summary><b>📱 Mobile Preview — Native Android APK & iOS IPA (Zero Termux)</b></summary>
<br />
<img src="./docs/showcase/mobile-showcase.png" alt="Atelier Tavern Mobile — Fine Edition Dark, 1999 Light, 2077 Dark" width="840" />
</details>

</div>

---

### Why Atelier Tavern?

- **True Zero-Server & Cross-Platform**: Everything lives in on-device IndexedDB — download a ready-to-run **Windows EXE**, **Android APK**, or **unsigned iOS IPA** (TrollStore / AltStore / SideStore) without Termux or self-hosted backends.
- **Built to Keep Prompt Caches Alive**: Anchors static definitions, constant lorebooks, and archived memory before `cache_control` (`5m`/`1h`) breakpoints while deferring dynamic/sticky lorebooks to the history tail.
- **SillyTavern-Compatible, Without the Clutter**: 1:1 SillyTavern regex engine, 3-layer lossless memory, AES-256-GCM sealed cards, and 3 UI modes (`Simple / Full / Developer`) across 4 light/dark themes (`Classic`, `Fine edition`, `1999`, `2077`).
- **First-Class Furry Authoring & Migration**: Built-in V3 authoring studio, FurryBar → AT structural migration, and curated Furry discovery.

---

## Architecture

**Atelier Tavern (TA)** is an open-source, client-resident LLM narrative runtime built on **React 19**, **TypeScript**, **IndexedDB (Dexie)**, and **Capacitor 9**. All character cards, embedded media blobs, lorebooks, conversation trees, memory ledgers, and API credentials remain strictly on-device with zero remote persistence.

### Core Systems

| Subsystem | Engineering Design |
| :--- | :--- |
| **Three-Layer Lossless Memory Engine** | Eliminates recursive summarization drift ("telephone-game detail decay") via three decoupled layers: (1) a configurable **verbatim recent sliding window** (8–20 turns raw); (2) an **append-only long-term chapter ledger** where older chapters are never overwritten; and (3) a **Pinned Micro-Detail Anchor Vault** (`item_clue`, `promise_hook`, `trait_bond`, `world_state`). Each turn parses `📝 本步短记` and `+ANCHOR` / `-ANCHOR` deltas at **zero extra token cost**; incremental chapter archival runs on a configurable step cadence (`manual / 6 / 10 / 15 / 20 steps`), prioritizing lightweight auxiliary models when configured. |
| **Three Modes, Four Looks** | **Simple** shows play only, **Full** everything a regular player uses, **Developer** adds regex editing, prompt order, context preview and raw values. A mode hides controls and never changes data or prompts. The looks **Classic** and **Fine edition** and, in the experimental mode, **1999** and **2077** come in light and dark; page parts morph into their counterparts on springs, and system bars follow. |
| **SillyTavern-Compatible Regex** | SillyTavern's regex engine ported field for field: global / preset / character scripts, placements, depth, trim strings, macros, run on edit, display-only and prompt-only scripts, bulk edit, presets, test mode and debugger. Scripts round-trip unchanged. |
| **Autopilot** | Drafts your next line on request, or carries the story on by itself: writes your lines, picks an offered choice, or lets the characters go on. Cancellable countdown, limits for rounds and cost, and it halts on typing, errors, empty replies or a low balance. |
| **Cache-Aligned Prompt Assembler** | Places static definitions, constant (blue-dot) worldbooks, memory archives, and director rules ahead of deterministic `cache_control` breakpoints (`5m` / `1h`), deferring dynamic keyword/sticky (green-dot) lorebooks to history tail to prevent prefix cache drift on Anthropic and OpenRouter routes. |
| **Three-Mode Hidden-Block Director Protocol** | Switchable per session directly in the model sheet: **Smart** (preserves bespoke card director blocks verbatim while overlaying non-invasive memory delta hooks; applies the native cinema director schema to plain cards), **Slim** (retains the five prose-critical planning primitives—character psychology, three-shot framing, spoiler/knowledge isolation, species body-check, and anti-repetition—while stripping legacy FB-era echo overhead such as repeated lorebook indices, persona dumps, empty event pools, and duplicated memory tables), and **Raw** (strictly unmodified card execution). |
| **Lv.1 Sealed Card Protection (`atelier_sealed_v1`)** | Client-side **AES-256-GCM** envelope embedded in standard Character Card V3 PNG (`tEXt`) and JSON payloads. Public cards remain zero-friction to import and play, while core lore, director rules, lorebooks, and regex scripts stay encrypted at rest in IndexedDB, decrypt strictly in memory during prompt assembly, lock out studio editing/re-export, inject optional anti-extraction guards, and redact all protected segments in context/payload previews. |
| **Multi-Provider BYOK & Live Model Discovery** | First-class templates for **OpenRouter** (pure-provider routing lock, prompt caching, SSE cost & balance reconciliation), **DeepSeek**, **Zhipu GLM / Aliyun Bailian / Volcengine Ark Coding Plans**, **SiliconFlow**, **Kimi**, **MiniMax**, and keyless local **Ollama / LM Studio** endpoints. Live `/models` discovery exposes full provider catalogs with search and arbitrary custom model IDs. |
| **Authoring Studio & FurryBar → AT Migration** | Unlimited-length V3 character & grand-world authoring, multi-storyline partitioning, bulk lorebook parsing, AI blueprint polishing, and FurryBar → AT migration (streaming AI structural splitting with >32k lorebook offload and anti-shrinkage validation, plus a zero-token offline rule splitter and local open-source model setup guide). |
| **Curated Furry Discovery & Workshop Tagging** | Aggregates WyvernChat, Chub, Pygmalion, and CharacterTavern with heuristic/small-model anti-kemonomimi auditing, automatic Chinese localization, lossless English-card-to-Chinese-prose mode, unified 4-tier content rating (`12+ / 16+ / 18+ / 18+ Intense`), and exact-boundary `#atelier-tavern-workshop` filtering. |
| **Native Android Runtime Bridge** | Custom Capacitor plugin (`AtelierHttpPlugin`) providing native streaming SSE transport, scoped-storage `MediaStore.Downloads` export (`Download/AtelierTavern/`) with zero legacy storage permissions, edge-to-edge inset adaptation, and layered Android back-gesture interception. |

---

## Installation & Builds

### Prebuilt Binaries
Download directly from [GitHub Releases](https://github.com/Zyyandrop/Atelier-Tavern/releases):
- **Windows (x64)**:
  - `AtelierTavern-vX.XX.X-Windows-Setup.exe` — Standard installer (per-user, no admin required, desktop shortcut).
  - `AtelierTavern-vX.XX.X-Windows-Portable.exe` — Single-file portable app (double-click to run, zero installation).
  - *Automatically inherits your Windows System Proxy (Clash / v2rayN / VPN) while connecting directly to local Ollama.*
- **Android**: `AtelierTavern-vX.XX.X-Android.apk` — Direct APK install.
- **iOS (Unsigned `.ipa`)**: `AtelierTavern-vX.XX.X-iOS-Unsigned.ipa` — Prebuilt unsigned `.ipa` with full native Swift `AtelierHttpPlugin` (SSE streaming, iOS Files export, Dynamic Island safe-area). Sideload onto iPhone/iPad using **TrollStore**, **AltStore**, **SideStore**, or **Sideloadly**.

### Local Development & Verification

```bash
# 1. Install dependencies (Node.js 20+)
npm install

# 2. Run local Web client + API proxy
npm run dev

# 3. Typecheck, production bundle, and full automated engine suite
npm run build
npm run test:e2e

# Interface tests in a browser (Edge by default; ATELIER_BROWSER=chrome for Chrome)
npm run test:ui

# 4. Sync Capacitor assets and assemble Android APK (JDK 21 + Android SDK)
npm run apk:sync
cd android && ./gradlew assembleDebug
```

---

### Versioning (`X.XX.X`)
- **`X` (Major)**: Major architectural / breaking overhaul (`1.00.0` → `2.00.0`)
- **`XX` (Minor, 2-digit)**: Feature / medium update (`2.03.0` → `2.04.0`)
- **`X` (Patch)**: Bugfix / minor patch (`2.04.0` → `2.04.1`)

Full release history: [CHANGELOG.md](./CHANGELOG.md).

## Feedback & Contributing

One person's testing never catches every rough edge. If you hit a bug, felt annoyed by a flow, or wish something worked better, please open an issue:

- **[Report a bug](https://github.com/Zyyandrop/Atelier-Tavern/issues/new?template=bug_report.yml)** — crashes, layout glitches, or broken behavior.
- **[Share a pain point / UX idea](https://github.com/Zyyandrop/Atelier-Tavern/issues/new?template=ux_pain_point.yml)** — no code knowledge needed; plain player notes are the most helpful.
- **Pull requests** are welcome too (for larger changes, open a quick issue first so we stay aligned).

> **Privacy note**: Please never paste API keys, tokens, or private chat logs into issues.

## Support (Optional)

All core features of Atelier Tavern stay **permanently free and open-source** under AGPL-3.0. No paywalls, no locked features.

If this project saved you some hassle and you'd like to buy the author a coffee, here are my **official** pages (also listed for creator verification):

- **Ko-fi (International)**: [`KOZyyandropf` · ko-fi.com/kozyyandropf](https://ko-fi.com/kozyyandropf)
- **Afdian / 爱发电 (China)**: [`Zyyandrop` · afdian.com/a/aizyyandroppfad](https://afdian.com/a/aizyyandroppfad)

## License

Licensed under the **[GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE)**.

Any derivative work—including modified forks, redistributed binaries/APKs, or modified web deployments exposed over a network—must disclose its complete modified source code under the same AGPL-3.0 license and retain original attribution.

---

## 中文文档

**Atelier Tavern (TA)** 是一款**本地优先（Local-First）、零服务器开源 AI 叙事运行时与角色创作工作台**（内置 Furry 长篇叙事生态头等适配），基于 **React 19**、**TypeScript**、**IndexedDB (Dexie)** 与 **Capacitor 9** 构建，提供 **Windows、Android APK、iOS IPA 与 Web** 四端支持。全部角色卡、内嵌图像资源、世界书、对话树、记忆账本与 API 凭据均仅存储于用户本地设备，不经过任何远程托管服务。

### 核心子系统

| 子系统 | 架构与工程实现 |
| :--- | :--- |
| **三层无损记忆引擎** | 面向长篇剧情设计，从根源消除传统“每 N 轮覆写总结”导致的传话失真与细节丢失：（1）**原文保鲜滑窗**（可调 8–20 轮原始正文直传）；（2）**只追加不覆写的长期章节账本**，历史章节永不二次压缩；（3）**微细节锚点保险库**（按 `物品线索 / 承诺伏笔 / 习性关系 / 局势时间` 分类固化）。每轮回复后由本地解析器以 **0 额外 Token 消耗** 自动捕获 `本步短记` 及 `+ANCHOR / -ANCHOR` 变化量，并支持按可调步数（手动 / 6 / 10 / 15 / 20 步）优先调用轻量辅助模型在后台增量归档。 |
| **三种模式与四套外观** | **简洁模式**只留游玩所需，**完整模式**包含进阶玩家的全部功能，**开发者模式**再加上正则编辑、提示词编排、上下文预览与原始数值。模式只决定显示什么，不改数据，也不改发送内容。外观有**原版**和**典藏版**，打开实验模式后还有 **1999** 和 **2077**，各有深浅两色；切换页面时，旧页面的部件逐个变成新页面的部件，系统栏颜色同步跟随。 |
| **与 SillyTavern 一致的正则** | 逐字段移植 SillyTavern 的正则引擎：全局 / 预设 / 角色三级脚本、作用位置、深度、修剪、宏、编辑时运行、仅显示与仅提示词、批量编辑、正则预设、测试模式与调试器。脚本导入再导出保持不变。 |
| **代写与自动推进** | 可让 AI 代写你的下一句草稿，也可让故事自己往下走：替你写、替你选一个选项，或只让角色继续。每轮之前有可取消的倒计时，可设轮数与费用上限；开始打字、出错、空回复或余额过低时自动停下。 |
| **缓存对齐的 Prompt 编排器** | 将静态设定、常驻蓝灯世界书、记忆归档与导演协议统一锚定于 `cache_control`（`5m` / `1h`）静态前缀断点之前，同时将动态绿灯/粘性世界书延迟至历史尾部注入，确保在 Anthropic 与 OpenRouter 路由下维持高比例前缀缓存命中，避免缓存漂移。 |
| **三档隐藏块导演协议** | 支持在模型选择面板内按会话实时切换：**智能模式**（自动识别原卡自带导演引擎并完整保留其结构，仅无侵入叠加记忆锚点钩子；普通卡则启用原生电影导演规范）、**黄金瘦身模式**（保留决定长篇文笔与张力的 5 大核心——角色心理潜台词、远/近/特写三镜头、防剧透与知情隔离、兽形防人化自检、防复读，同时剥离世界书目录、玩家自设复读、空事件池及旧记忆表等冗余输出）、以及 **纯原卡模式**（完全按原卡设定执行）。 |
| **Lv.1 保护卡封包（`atelier_sealed_v1`）** | 基于标准 Character Card V3 PNG (`tEXt`) / JSON 扩展字段的客户端 **AES-256-GCM** 加密封包方案。公开发布后玩家可零门槛直接导入游玩；核心人设、导演规则、世界书与正则在 IndexedDB 中始终以密文态存储，仅在构建请求时于内存瞬时解密，界面禁用创作站编辑、润色与明文导出，上下文预览与原始 API JSON 全程脱敏，并支持可选防套话保密约束。 |
| **多平台 BYOK 与全量模型发现** | 内置 **OpenRouter**（纯净节点锁、缓存计费与真实账单/余额回溯）、**DeepSeek**、**智谱 GLM / 阿里云百炼 / 火山方舟 Coding Plan**、**硅基流动**、**Kimi**、**MiniMax** 及本地 **Ollama / LM Studio** 免 Key 直连模板；支持通过 `/models` 实时拉取节点全量模型列表、检索切换及自定义模型 ID。 |
| **创作站与 FurryBar → AT 迁移** | 无字数上限的 V3 角色卡与大世界卡编辑、多故事线分区、批量世界书解析、多存档点（存档 / 读档 / 分支）、自定义旅人身份与 AI 生成；提供 FurryBar 角色卡迁移工具，支持流式 AI 结构化拆分（超 32k 长文自动世界书分流与防缩水校验）、0 消耗离线规则拆解及本地开源模型配置指引。 |
| **Furry 净网广场与专属工坊** | 聚合 WyvernChat、Chub、Pygmalion 与 CharacterTavern 等公开数据源，内置启发式与小模型鉴兽过滤、自动中文翻译、英文底卡无损中出模式、全站统一 4 档内容分级（`12+ / 16+ / 18+ / 18+ 慎选`）及精确边界匹配的 `#atelier-tavern-workshop` 工坊筛选。 |
| **Android 原生桥接层** | 通过自研 Capacitor 插件（`AtelierHttpPlugin`）提供原生流式 SSE 传输、基于 `MediaStore.Downloads` 的免权限文件落盘（写入 `Download/AtelierTavern/`）、Android 全面屏安全区适配以及分层手势返回键拦截。 |

### 安装与构建

直接前往 [GitHub Releases](https://github.com/Zyyandrop/Atelier-Tavern/releases) 下载对应平台安装包：
- **Windows 电脑版（x64，免装 Node.js）**：
  - `AtelierTavern-vX.XX.X-Windows-Setup.exe`（标准安装版，支持桌面快捷方式）
  - `AtelierTavern-vX.XX.X-Windows-Portable.exe`（单文件绿色免安装版，双击即用）
  - *内置本地后端，自动继承 Windows 系统代理（Clash / v2rayN / VPN），本机 Ollama 自动直连。*
- **Android 手机版**：下载 `AtelierTavern-vX.XX.X-Android.apk` 直接安装。
- **iOS 苹果版（未签名 `.ipa`）**：下载 `AtelierTavern-vX.XX.X-iOS-Unsigned.ipa`，已内置完整原生 Swift 网络流式插件与「文件」App 导出支持；使用 **巨魔（TrollStore）**、**AltStore**、**SideStore** 或 **Sideloadly** 手动签名侧载安装即可。
- **本地开发与验证**：执行 `npm install` 后运行 `npm run dev` 启动本地 Web 服务；`npm run desktop:win` 本地打包 Windows 安装包；`npm run build && npm run test:e2e` 运行全量引擎自动化测试；`npm run test:ui` 在浏览器里跑界面测试（用本地替身模型，不花额度）；Android 构建使用 `npm run apk:sync` 并在 `android/` 下执行 `./gradlew assembleDebug`。

### 社区工坊目录

#### Appwrite 新加坡工坊

在 Appwrite 免费项目选新加坡，启用匿名会话。创建数据库 `atelier_workshop` 和仅服务器可读写的 `cards` 表。表列为 `metadata`（text）、`cardJson`（mediumtext）、`authorId`（varchar，长度 64）、`visible`（boolean）、`reports`（text）、`revision`（integer）。创建 `visible` 索引。

通过 `node scripts/package-appwrite-workshop.mjs <部署包路径.tar.gz>` 生成函数部署包。在 Appwrite 创建 Node.js 22 函数 `atelier-workshop`，入口 `index.js`，构建命令 `npm install`，执行权限给已登录用户（含匿名会话），动态 API Key 开启 `rows.read` 和 `rows.write`。投稿通过匿名会话验证。在同一数据库创建服务端专用表 `posting_cooldowns`，启用两个必填列 `nextAllowedAt`（bigint 毫秒时间戳）和 `revision`（integer）。每个匿名身份成功发布新卡后需等 48 小时，同内容的成功重试不会再次计入。

构建前将 `VITE_ATELIER_WORKSHOP_APPWRITE_PROJECT` 设为该测试项目 ID。网页测试需在项目中允许前端主机名。Appwrite 走新加坡区域 API 和同步函数执行，复用创作站、工坊筛选和 24 小时举报下架规则。

#### CloudBase 安卓内测

云函数源码位于 `cloudbase/functions/atelier-workshop-pilot`。建立独立的 CloudBase 测试环境，开启匿名登录，仅开放这个云函数给匿名角色。在文档型数据库创建服务端专用集合 `atelier_workshop_pilot_cards`，索引为 `visible` 升序及 `createdAt` 降序。部署普通事件函数 `atelier-workshop-pilot`。

构建前将 `VITE_ATELIER_WORKSHOP_CLOUD_ENV` 设为该测试环境 ID。作者在创作站确认公开范围后，投稿 V3 JSON 测试卡并选择内容分级。目录与下载使用 App 自己的匿名身份。最近 24 小时收到 6 个不同匿名身份的举报时，卡片自动隐藏。测试环境列表最多显示最近 100 张上架卡，单卡上限 128 KB。请用合成的全年龄测试卡。

#### 静态目录

在构建环境中设置 `VITE_ATELIER_WORKSHOP_INDEX_URL`，指向由项目运营方控制的公开 HTTPS JSON 目录。浏览器和桌面端需要目录及卡文件允许跨域读取。目录地址未设置时，社区工坊会显示未配置状态。

```json
{
  "version": 1,
  "cards": [
    {
      "origin": "player_upload",
      "id": "north-watch",
      "name": "北境巡林官",
      "author": "春松",
      "format": "json",
      "rating": "12+",
      "tags": ["Furry", "狼", "奇幻"]
    }
  ]
}
```

目录只应收录已通过自有投稿流程审核的玩家作品。卡片位于目录旁的 `cards/<id>.json` 或 `cards/<id>.png`。可选字段包括 `tagline`、`description`、`firstMesPreview`、`tokenCount`、`lorebookCount` 和 `updatedAt`，有封面时可设置 `hasCover: true` 并放置 `covers/<id>.png`。当前版本负责浏览、搜索和导入，在线投稿服务需单独接入。

### 反馈痛点与共建

一个人测试很难发现所有别扭的地方。如果你玩的时候遇到了卡顿、闪退、操作不顺手，或者觉得哪里可以更好用，欢迎直接提 Issue：

- **[报告 Bug](https://github.com/Zyyandrop/Atelier-Tavern/issues/new?template=bug_report.yml)**：闪退、显示异常、流程报错。
- **[痛点吐槽与建议](https://github.com/Zyyandrop/Atelier-Tavern/issues/new?template=ux_pain_point.yml)**：不需要懂代码，直接用大白话说哪里卡手、难找或用着不爽就行。
- **也欢迎提交 PR**：大改动建议先开个 Issue 简单对齐一下思路，免得白费功夫。

> **隐私提醒**：提交 Issue 时请勿贴出 API Key、密钥或私人聊天记录。

### 支持作者（可选 · 官方入驻认证）

Atelier Tavern 的全部核心功能**永久免费开源（AGPL-3.0）**，不锁功能、无付费墙。

如果你觉得它帮你省了折腾时间、愿意请作者喝杯咖啡，以下是我本人（`Zyyandrop`）的**官方支持主页**（同时也作为平台入驻本人认证）：

- **爱发电（国内）**：[`aizyyandroppfad` · afdian.com/a/aizyyandroppfad](https://afdian.com/a/aizyyandroppfad)（昵称：`Zyyandrop`）
- **Ko-fi（海外）**：[`KOZyyandropf` · ko-fi.com/kozyyandropf](https://ko-fi.com/kozyyandropf)

### 开源协议

本项目基于 **[GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE)** 强传染协议开源。任何基于本仓库进行的二次开发、修改分发（含重新打包的 APK 或桌面客户端）以及修改后通过网络对外提供服务的衍生站点，均须以 AGPL-3.0 协议完整公开修改后的源代码，并保留原作者署名与协议声明。
