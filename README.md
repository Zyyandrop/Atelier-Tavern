# 🐾 Atelier Tavern (TA)

**零服务器 · 全本地存储 · 专为 Furry 长篇叙事打造的开源 AI 酒馆客户端（Web + Android APK）**

> 所有角色卡、世界书、对话分支与 API Key 均 100% 存储在用户自己的设备（IndexedDB），支持直连 OpenRouter、DeepSeek、国内 Coding Plan 套餐及本地 Ollama 开源模型。

---

## ✨ 核心特性

- **🎬 黄金导演隐藏块 & 三层防吞细节记忆引擎**
  - 在模型选择页一键切换 **🤖 智能模式 / ⚡ 黄金瘦身模式 / 📜 纯原卡模式**：保留角色心理潜台词、三镜头分镜、防剧透秘密墙、兽形防人化自检、防复读 5 大电影级灵魂，剥离冗余复读，最高节省 45%+ 输出 Token。
  - 彻底告别“每 10 轮覆写总结吞掉小细节”：**原文保鲜滑窗** + **每步 0 消耗自动捕获 `📝 本步短记` 与 `📌 细节钉子户锚点（物品/承诺/习性/局势）`** + **增量追加长期章节（老章节永不重写）**，且整块置入静态缓存前缀区（Prompt Caching 零失真）。
- **🔌 全平台 API 一键接入 & 动态拉取全部模型**
  - 内置 9 大平台模板：**OpenRouter**（支持纯净节点锁 + Prompt Caching 省钱 + 真实账单/余额查询）、**DeepSeek 官方**、**智谱 GLM Coding Plan**、**阿里云百炼 Coding Plan**、**火山方舟 Coding Plan**、**硅基流动**、**Kimi**、**MiniMax**、以及 **本地 Ollama / LM Studio 免 Key 直连**。
  - 模型选择页内置 **「展开更多模型」**，支持实时拉取任意节点全部可用模型列表与搜索切换。
- **🔒 Lv.1 防看源码保护卡（公开发布零门槛游玩）**
  - 创作站发布至创意工坊时支持二选一：**Lv.0 完全公开** 或 **Lv.1 防看源码保护卡**（AES-256-GCM 封包核心设定、导演规则、世界书与正则）。
  - 玩家零门槛直接导入开玩，但无法查看源码、无法在创作站二改/AI 魔改、无法明文导出，且工作台上下文预览自动脱敏。
- **🔄 FB → TA 一键无损迁移 + 大师架构 AI 润色**
  - 把 FurryBar 角色卡整段粘贴进来，支持调用已接 API 或本地开源模型自动无损拆分为标准 V3 角色卡 + 世界书（含超长文本防缩水保护与 0 消耗离线规则拆分）。
- **🧭 Furry 净网广场 & 专属创意工坊**
  - 聚合 WyvernChat / Chub / Pygmalion / CharacterTavern 等公开源，内置防套皮鉴兽、自动中文翻译、4 档内容分级（`12+ / 16+ / 18+ / 18+ 慎选`）与 `仅工坊卡` 严格标签过滤。
- **📱 原生级手机体验（Android APK）**
  - 微信 / FurryBar 风格「AI 聊天」首页列表、丝滑 60fps 微交互动画、原生系统下载落盘（`Download/AtelierTavern/`）、分级手势返回键防误退、剧情多存档点（Save/Load/分支）与自定义旅人档案（含 AI 辅助生成）。

---

## 📦 下载安装

### Android 手机（开箱即用）
前往本仓库右侧 **[Releases](../../releases)** 页面，下载最新的 **`AtelierTavern-Furry-Local.apk`** 直接安装即可。

### iPhone / iPad
- **方式 A（免 Mac 自签本地包）**：在 GitHub Actions 中手动触发 `Build Release` 工作流并勾选 `build_ios`，云端 macOS 会自动编译未签名 `.ipa`，配合 AltStore / SideStore / TrollStore 信任安装。
- **方式 B（桌面/浏览器访问）**：在电脑或局域网运行 Web 版，Safari 打开后「添加到主屏幕」即可全屏使用。

---

## 🛠️ 本地开发与自行编译

### 环境要求
- Node.js 20+
- （如需编译 Android APK）JDK 21 & Android SDK

### 1. 启动 Web 开发模式
```bash
npm install
npm run dev
```
打开浏览器访问 `http://localhost:5173`。

### 2. 运行全量自动化测试
```bash
npm run build
npm run test:e2e
```

### 3. 编译 Android APK
```bash
npm run apk:sync
cd android
./gradlew assembleDebug
# 生成文件位于 android/app/build/outputs/apk/debug/app-debug.apk
```

---

## 📄 开源协议（强传染开源 · 禁止闭源套壳）

本项目基于 **[GNU AGPL-3.0 License](./LICENSE)** 开源（与 SillyTavern 同款强开源协议）：

- ✅ 允许自由学习、使用、二次开发与魔改；
- 🔒 **强制同等开源**：任何基于本仓库代码进行**二创、魔改、重新打包分发（含 APK / 客户端）或部署为在线网站对外提供服务**的衍生作品，均**必须以 AGPL-3.0 协议完整公开修改后的源代码**，并保留原作者署名与协议声明；
- 🚫 严禁将本项目闭源套壳或修改后不公开源码。

> 所有用户数据与 API Key 均仅保存在用户本机，不经过任何作者自建服务器。
