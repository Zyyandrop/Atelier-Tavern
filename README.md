<div align="center">

# Atelier Tavern

**A local-first, zero-server narrative roleplay runtime and character authoring studio for long-context Furry storytelling.**

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](./LICENSE)
[![Release](https://img.shields.io/github/v/release/Zyyandrop/Atelier-Tavern?label=Release&color=5B5CE6)](https://github.com/Zyyandrop/Atelier-Tavern/releases)
[![Platform](https://img.shields.io/badge/Platform-Web%20%7C%20Android%20APK%20%7C%20iOS%20CI-111827.svg)](#installation--builds)
[![Stack](https://img.shields.io/badge/Stack-React%2019%20%C2%B7%20TypeScript%20%C2%B7%20Dexie%20%C2%B7%20Capacitor%209-0F172A.svg)](#architecture)

[English](#architecture) · [中文概述](#中文概述) · [Releases](https://github.com/Zyyandrop/Atelier-Tavern/releases)

</div>

---

## Architecture

**Atelier Tavern (TA)** is an open-source, client-resident LLM narrative runtime built on **React 19**, **TypeScript**, **IndexedDB (Dexie)**, and **Capacitor 9**. All character cards, embedded media blobs, lorebooks, conversation trees, memory ledgers, and API credentials remain strictly on-device with zero remote persistence.

### Core Systems

| Subsystem | Engineering Design |
| :--- | :--- |
| **Three-Layer Lossless Memory Engine** | Eliminates recursive summarization drift ("telephone-game detail decay") via three decoupled layers: (1) a configurable **verbatim recent sliding window** (8–20 turns raw); (2) an **append-only long-term chapter ledger** where older chapters are never overwritten; and (3) a **Pinned Micro-Detail Anchor Vault** (`item_clue`, `promise_hook`, `trait_bond`, `world_state`). Each turn parses `📝 本步短记` and `+ANCHOR` / `-ANCHOR` deltas at **zero extra token cost**; incremental chapter archival runs on a configurable step cadence (`manual / 6 / 10 / 15 / 20 steps`), prioritizing lightweight auxiliary models when configured. |
| **Cache-Aligned Prompt Assembler** | Places static definitions, constant (blue-dot) worldbooks, memory archives, and director rules ahead of deterministic `cache_control` breakpoints (`5m` / `1h`), deferring dynamic keyword/sticky (green-dot) lorebooks to history tail to prevent prefix cache drift on Anthropic and OpenRouter routes. |
| **Three-Mode Hidden-Block Director Protocol** | Switchable per session directly in the model sheet: **Smart** (preserves bespoke card director blocks verbatim while overlaying non-invasive memory delta hooks; applies the native cinema director schema to plain cards), **Slim** (retains the five prose-critical planning primitives—character psychology, three-shot framing, spoiler/knowledge isolation, species body-check, and anti-repetition—while stripping legacy FB-era echo overhead such as repeated lorebook indices, persona dumps, empty event pools, and duplicated memory tables), and **Raw** (strictly unmodified card execution). |
| **Lv.1 Sealed Card Protection (`atelier_sealed_v1`)** | Client-side **AES-256-GCM** envelope embedded in standard Character Card V3 PNG (`tEXt`) and JSON payloads. Public cards remain zero-friction to import and play, while core lore, director rules, lorebooks, and regex scripts stay encrypted at rest in IndexedDB, decrypt strictly in memory during prompt assembly, lock out studio editing/re-export, inject optional anti-extraction guards, and redact all protected segments in context/payload previews. |
| **Multi-Provider BYOK & Live Model Discovery** | First-class templates for **OpenRouter** (pure-provider routing lock, prompt caching, SSE cost & balance reconciliation), **DeepSeek**, **Zhipu GLM / Aliyun Bailian / Volcengine Ark Coding Plans**, **SiliconFlow**, **Kimi**, **MiniMax**, and keyless local **Ollama / LM Studio** endpoints. Live `/models` discovery exposes full provider catalogs with search and arbitrary custom model IDs. |
| **Authoring Studio & Lossless FB → TA Migration** | Unlimited-length V3 character & grand-world authoring, multi-storyline partitioning, bulk lorebook parsing, AI blueprint polishing, and one-shot FurryBar-to-TA migration (streaming AI structural splitting with >32k lorebook offload and anti-shrinkage validation, plus a zero-token offline rule splitter and local open-source model setup guide). |
| **Curated Furry Discovery & Workshop Tagging** | Aggregates WyvernChat, Chub, Pygmalion, and CharacterTavern with heuristic/small-model anti-kemonomimi auditing, automatic Chinese localization, lossless English-card-to-Chinese-prose mode, unified 4-tier content rating (`12+ / 16+ / 18+ / 18+ Intense`), and exact-boundary `#atelier-tavern-workshop` filtering. |
| **Native Android Runtime Bridge** | Custom Capacitor plugin (`AtelierHttpPlugin`) providing native streaming SSE transport, scoped-storage `MediaStore.Downloads` export (`Download/AtelierTavern/`) with zero legacy storage permissions, edge-to-edge inset adaptation, and layered Android back-gesture interception. |

---

## Installation & Builds

### Prebuilt Binaries
- **Android**: Download `AtelierTavern-Furry-Local.apk` from [GitHub Releases](https://github.com/Zyyandrop/Atelier-Tavern/releases).
- **iOS (Unsigned IPA)**: Trigger the [`Build & Release`](./.github/workflows/build-release.yml) GitHub Actions workflow with `build_ios=true` to compile an unsigned `.ipa` on a GitHub-hosted macOS runner for sideloading via AltStore, SideStore, or TrollStore.

### Local Development & Verification

```bash
# 1. Install dependencies (Node.js 20+)
npm install

# 2. Run local Web client + API proxy
npm run dev

# 3. Typecheck, production bundle, and full automated engine suite
npm run build
npm run test:e2e

# 4. Sync Capacitor assets and assemble Android APK (JDK 21 + Android SDK)
npm run apk:sync
cd android && ./gradlew assembleDebug
```

---

## License

Licensed under the **[GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE)**.

Any derivative work—including modified forks, redistributed binaries/APKs, or modified web deployments exposed over a network—must disclose its complete modified source code under the same AGPL-3.0 license and retain original attribution.

---

## 中文概述

**Atelier Tavern (TA)** 是一款面向 Furry 长篇叙事场景的**纯本地、零服务器开源 AI 酒馆运行时与创作工具**（Web + Android APK），基于 React 19、TypeScript、IndexedDB (Dexie) 与 Capacitor 9 构建。全部角色卡、内嵌图像资源、世界书、对话树、记忆账本与 API 凭据均仅存于本机。

### 核心架构与特性
- **三层无损防吞细节记忆引擎**：由「原文保鲜滑窗（8–20 轮原文）」「只追加不覆写的长期章节线」「📌 细节钉子户保险库（物品线索 / 承诺伏笔 / 习性关系 / 局势时间）」构成；每轮回复后 **0 消耗自动捕获** `本步短记` 与 `+ANCHOR / -ANCHOR` 变化量，并支持按可调步数（手动 / 6 / 10 / 15 / 20 步）优先调用轻量小模型后台增量归档。
- **缓存对齐的 Prompt 编排与三档导演隐藏块协议**：静态设定、常驻蓝灯世界书、记忆库与导演规则统一锚定在 Prompt Caching 静态前缀区，动态绿灯词条后置防缓存漂移；模型选择页支持一键切换 **智能模式**（兼容原卡自带导演引擎并无侵入叠加锚点钩子）、**黄金瘦身模式**（保留角色心理、三镜头、防剧透秘密墙、兽形防人化与防复读 5 大核心，剥离世界书目录/自设/旧记忆等冗余复读）与 **纯原卡模式**。
- **Lv.1 防看源码保护卡（`atelier_sealed_v1`）**：基于标准 V3 PNG/JSON 扩展字段的 **AES-256-GCM** 封包。公开发布后所有玩家零门槛导入游玩；核心设定、规则、世界书与正则在 IndexedDB 保持密文态、仅发送时内存瞬时解密，界面禁用编辑/润色/明文导出，工作台预览与原始请求 JSON 全程脱敏，并可选注入防套话指令。
- **多平台 API 接入与动态模型拉取**：内置 OpenRouter（纯净节点锁、缓存省钱、实时账单与余额）、DeepSeek、智谱/百炼/方舟 Coding Plan、硅基流动、Kimi、MiniMax 及本地 Ollama / LM Studio 免 Key 直连模板，支持实时拉取并检索节点全量模型。
- **创作站、FB → TA 无损迁移与 Furry 净网工坊**：支持无字数上限 V3 角色/大世界创作、多故事线分区、多存档点读档/分支、自设旅人档案与 AI 生成、FB 角色卡一键流式无损拆分（含超长世界书分流、离线规则拆解与本地开源模型指南），以及多源 Furry 广场（防套皮鉴兽、自动中文翻译、英卡无损中出、4 档内容分级与专属工坊标签严格过滤）。
- **Android 原生桥接**：内置 `AtelierHttpPlugin` 实现原生流式 SSE、Android `MediaStore.Downloads` 免权限原生落盘（`Download/AtelierTavern/`）、全面屏安全区适配与分层手势返回键拦截。

### 开源协议
本项目采用 **[GNU AGPL-3.0](./LICENSE)** 强传染开源协议：基于本仓库进行的任何二次开发、魔改打包分发（含 APK/客户端）或部署为在线服务对外提供访问的衍生版本，均须以 AGPL-3.0 协议完整开源修改后的源代码并保留原作者署名，禁止闭源套壳。
