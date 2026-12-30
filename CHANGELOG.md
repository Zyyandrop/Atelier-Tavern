# Changelog

Atelier Tavern follows the `X.XX.X` versioning scheme (`Major.Minor.Patch`, 2-digit minor).
Android `versionCode` maps monotonically via `major * 1000 + minor * 10 + patch`.

---

## v4.x

### `v4.01.1` (`versionCode 4011`) — Film Light, Real Wear, Reflections, Lettering

**Fixed**
- **Random words from Chinese models**: DeepSeek, MiniMax, GLM, Kimi, Qwen, Doubao, Hunyuan, ERNIE and MiMo are never asked with a temperature above 1. Above that they are likely to mix languages and signs. Other models get the value of the slider as before.
- **Options that jumped while they were written**: when the next set of options begins, the last one stays until there is something to show.
- **Chub cards that could not be downloaded** (404): after the usual address the app also tries the picture named in the card's own data, and then builds the card from that data, with SillyTavern's mapping of the fields.

**Light and matter** (Settings › Appearance)
- **Film light for the Fine edition, 1999 and 2077**: one lamp for the whole window. It falls off as light does, shadows lean to a cool tone and lights to a warm one, and nothing gets quite black. By day the Fine edition has the sun through a window. The switch is `Real light`; in the Fine edition it no longer needs the experimental mode. Text stays at 4.5 to 1 or better in the darkest corner.
- **Wear that is made, not faded in**: the scratches, rings, stains and folds of 1999 are drawn on the graphics card from noise, with a height, a normal and a roughness of their own. More wear is more marks. In the scene corners and edges wear first.
- **Reflections**, with a switch and a strength of their own: the lacquered tray of 1999 and the glass plate of 2077 mirror what stands on them.
- **Haze and dust** in the light of the lamp (1999) and of the projector (2077), and shadows that get longer and softer the further a thing is from its ground, and darkest where it touches.

**Lettering**
- The title before a chat in 1999: a gilt star on a thread is the only lamp, the first letter is gilt, and the number of the chapter stands behind the name.
- The large titles of 2077 are cut from bent metal.

**Pace**
- 2077 moves at 0.85 of its former speed, 1999 a little slower than before. What answers a finger is as quick as it was.

**Support**
- 1999 and 2077 stay free. Whoever puts one on is asked whether to buy the author a coffee, and can say not to be asked again. The ways to pay are listed in `src/support.ts`, which is still empty.

### `v4.00.1-preview` (`versionCode 4001`) — Venice.ai, ComfyUI-Style Paint Controls, Seed & Official API Links

- **Venice.ai provider & OpenAI-compatible image generation**: added Venice.ai to the connection catalog and added a `生图服务` / Paint Provider switcher inside AI Paint to choose between OpenRouter, Venice.ai, and generic OpenAI-compatible image endpoints.
- **Major image model catalog & prompt translator**: aligned model parameters across OpenAI GPT Image, xAI Grok Imagine, Google Nano Banana, Meta Muse, ByteDance Seedream, FLUX, Qwen Image, and MiniMax Image, with an optional lightweight-model prompt translator.
- **Seed & ComfyUI-style advanced paint controls**: added fixed/random Seed control plus a collapsible advanced panel (negative prompt, aspect ratio, batch generation, resolution, quality, output format, background mode, and Venice steps/CFG scale), dynamically adapting to each upstream model's supported fields.
- **Official API key & Coding Plan links on every provider**: added direct official links next to each service in Settings → Connections (OpenRouter, Venice.ai, OpenAI, Anthropic, Gemini, xAI Grok, DeepSeek, Zhipu GLM, Alibaba Bailian, Volcengine Ark, SiliconFlow, Kimi, MiniMax, and Ollama).
- Safety guards remain intact (`isMinorObfuscationRegex` and image-gen `HOUSE_RULES` unchanged from `v4.00.0`).

### `v4.00.0` (`versionCode 4000`) — New Interface, Three Modes, SillyTavern's Regex, Autopilot

**Interface**
- **Rebuilt from the ground up** for phone, tablet and desktop. Four places — Chats, Workshop, Studio, Settings — each a list and a page: side by side on a wide screen, one after the other on a phone.
- **Four looks, each light and dark**: Classic; the **Fine edition**, the same book bound in cloth, with larger serif titles, pictures as plates, a ribbon on the last story and foil that follows the light; and behind the switch **Experimental mode** (Settings › Appearance, off at first) **1999**, an inn's night desk of paper, tickets and lamplight, and **2077**, a machine of metal and light in a city at night. On a change of place the parts of one page turn into the parts of the next. Motion stops when the system asks for reduced motion.
- **Regex rows show what a rule does** in the 2077 look: what it finds and what it puts there, without opening it.
- **Tablets** have layouts of their own in 1999 and 2077 instead of a stretched phone page.
- **Energy saver** (Settings › Appearance, with the experimental looks): takes away the 3D scene behind 1999 and 2077 and leaves a still picture. The city of 2077 also falls back to it where a device has no WebGL 2.
- **Real light and real wear** (Settings › Appearance, with the experimental looks, off at first): a switch with one slider for each. One main lamp, and what it does not reach stays dark. 2077 is lit as in a film, with brushed metal, glass that has thickness, and mist between the towers. In 1999 the paper has its tooth, and things show that they have been used.
- **What the looks ask of a device**: below the experimental switch a small table names the chip, or the processor and graphics, for each mode, in the version for Android, iOS or a computer. Estimates.
- **Everything moves**: whatever comes, goes, opens, closes or changes places does so as a movement, in all four looks. It stands still where the system asks for less motion.
- System bars follow the look on Android and, new, on iOS. The title bar of the Windows app follows it too.

**Simple, Full and Developer mode**
- One switch decides how much is shown. Simple: play only. Full: everything a regular player uses. Developer: regex editing, prompt order, context preview, raw values.
- A mode only hides controls. It never changes data or the text sent to the model, and settings that stay active while hidden are listed.
- Whoever updates from 3.x starts in Full, with everything where it was.

**Regex: SillyTavern's own solution**
- SillyTavern's engine, ported field for field (AGPL-3.0, credited in the source): global, preset and character scripts; placements; depth; trim strings; macros in the find pattern; run on edit; "alter chat display", "alter outgoing prompt", or, with neither, the message itself.
- The same tools: groups, drag to reorder, bulk edit, regex presets, editor with test mode, debugger. A script exported again equals the imported file.
- Cards and presets that bring scripts ask before the first use.
- Scripts from 3.x are converted at the first start and act as before.
- The guard against rules that disguise minors as adults is now always on and has no switch.

**Autopilot**
- **Write for me**: drafts your next line into the composer, to be edited before it is sent.
- **Autopilot switch**: the story goes on without a choice from you. It writes your lines, picks one of the offered choices, or lets the characters go on alone.
- A countdown before each round can be cancelled. Typing, Stop, an error, an empty reply, a low balance or leaving the app halts it. Limits for rounds (5 by default) and cost. Off after every restart.

**Pictures painted by AI**
- With an OpenRouter connection, an image model paints a card's picture or a chat's background, also after the present picture. The list of models is OpenRouter's own; the cost is shown. Nothing is replaced before you take the picture.
- A card's picture can serve as the chat background.
- What a picture may show depends on the model. The app adds one fixed line to every request: no lettering, no nudity.

**Cards and chats**
- The line under a card is readable text and no longer the card's source.
- Chats can be renamed; cards go out as PNG, JSON or CHARX.

**Fixed**
- HTML in messages and cards is cleaned with DOMPurify. The old filter could be passed by some spellings, which let a card run script and read stored API keys.
- A continued or rewritten reply that was stopped half-way landed in a second message; it now stays in its own.
- On Android the keyboard no longer covers the field one types in.
- "Add greeting" did nothing in the phone version of the workbench.
- The switch for tool calls had no effect on some connections.
- Deleting the last persona or the last connection left the app without one.

**For developers**
- `App.tsx` (data, generation, navigation and 14 dialogs in one file) is split into `src/state`, `src/features`, `src/ui`, `src/looks` and `src/modes`; see `docs/UI-GUIDE.md`.
- `npm run test:ui` drives the interface in a browser against a stand-in model that costs nothing.

---

## v3.x

### `v3.10.7` (`versionCode 3107`) — Raw Passthrough ST Preset Mode & Smart Regex Unwrapping

- **Raw passthrough mode (`rawPassthrough`) for ST presets**: newly imported SillyTavern presets now default to `rawPassthrough: true` and `enforcePersonaAndStateBoundary: false`, skipping Atelier's extra built-in rating block, boundary wrapper, and default director block so prompts are sent as faithfully to the imported JSON as possible (while keeping the independent minor-obfuscation regex guard ON).
- **Toggle in Workbench → Prompt**: users can toggle「原样直通模式」on/off per preset slot at any time.
- **Bundled regex import parity**: importing a preset from Workbench → Prompt (or Marinara one-click import) now also saves its `extensions.regex_scripts` and reports any unexecuted `tavern_helper` JS scripts cleanly.
- **Smart regex unwrapping**: `parseSillyTavernRegexJson` now extracts `{ extensions: { regex_scripts: [...] } }` and `{ regex_scripts: [...] }`, accepts snake_case aliases (`find_regex` / `replace_string` / `script_name`), and gives a clear error when a preset JSON without embedded regex is selected in the Regex tab.

### `v3.10.6` (`versionCode 3106`) — Fix Android/iOS Empty File Picker on Import

- **Fixed native mobile file picker showing "无任何文件"**: added `fileInputAccept()` so native Android/iOS apps omit strict `accept` MIME filters (`.json`, `.charx`, `application/json`, etc.) that cause Capacitor `BridgeWebChromeClient` to attach `EXTRA_MIME_TYPES` and hide valid files in DocumentsUI / ColorOS `最近` (including WeChat/QQ downloads).
- **Content-sniffing JSON import**: universal `handleImportFiles` now also detects SillyTavern presets, regex scripts, and lorebooks when files are renamed to `.txt` or `.json.1` (up to 15 MB, skipping image/archive files).

### `v3.10.5` (`versionCode 3105`) — Open Preset Communities, Runtime Regex Guard & Mobile Layout Polish

- **Open, no-quiz preset communities added** to Workbench → Prompt → Recommended Presets: Reddit (`r/SillyTavernAI`), GitHub (`sillytavern-preset`), Hugging Face (`MarinaraSpaghetti` mirror & `Sphiratrioth`).
- **Runtime minor-obfuscation regex guard**: `applyPromptRegexScripts` now enforces the same guard at send time (default ON), protecting even against manually created or previously imported rules.
- **Clearer import button & mobile wrap polish**: updated the Sidebar import button label to clearly reflect cards, presets, regex, and lorebooks; added `flex-wrap` to the Regex tab header and Custom Rules action row for small Android screens.

### `v3.10.4` (`versionCode 3104`) — Android Dark System Bars, Web-Search 403 Fallback, Smart ST Importer, Custom Rules & Minor-Obfuscation Regex Guard

- **Android system bar theme sync**: status bar / display cutout (Dynamic Island / Fluid Cloud) and bottom gesture bar now automatically sync with light/dark theme (`#1F1D1A`/`#282521` dark with light icons; `#F4F1EA`/`#FBF9F4` light with dark icons), disable forced contrast scrims, persist across cold starts, and re-apply on resume/focus for Android 15/16/17 edge-to-edge devices.
- **OpenRouter HTTP 403 web-search fallback**: when `enableWebSearch` triggers a search-provider content-policy `HTTP 403`, `streamChatCompletion` now automatically strips server-side web plugins/tools (`plugins`, `enable_search`, etc. while preserving client tools, caching, and reasoning) and retries seamlessly.
- **Universal smart JSON importer (SillyTavern / community compatible)**: existing「导入」entry now auto-detects character cards, Chat Completion presets (including bundled `extensions.regex_scripts`), standalone regex scripts, and World Info lorebooks, creating a new preset slot without overwriting defaults.
- **Minor-term obfuscation regex guard (on by default)**: new toggle in Workbench → Regex automatically blocks prompt-scoped regex scripts that disguise minor/underage terms as adult terms during import.
- **Prompt Workbench upgrades**: multi-preset slot selector (switch / create / rename / export JSON / delete), collapsed recommended presets directory (Marinara live import, Celia, DEM V5, and 类脑ΟΔΥΣΣΕΙΑ preset forum link), and a collapsed「自定义内则」override block (paste/import `.txt`/`.md` to replace built-in rating wording strictly with your own text).
- **Macro & Lorebook engine upgrades**: added ST 1.18+ macros (`addvar`/`incvar`/`decvar`/`setglobalvar`/`getglobalvar`/`pick`/`roll`/`date`/`time`/`weekday`/`newline`/`trim`/`lastMessage` snapshots), fixed `lastMessage` macro wiring, added multi-`@D` & `role` support in `prompt-assembler`, and added bounded 2-pass recursive lorebook scanning.
- **Calm, clutter-free chat controls**: AI message `···` menu now includes「续写」(seamless append in same bubble)、「复制」and「忽略/恢复」(exclude from LLM context); chat header `···` menu includes「搜索对话」and「导出 Markdown」; model picker now includes a quick `Temperature` slider (`0.00–2.00`).
- **Cleaner rating & prose framing**: removed combative trigger phrasing from built-in `12+/16+/18+/18+_intense` templates and added concise anti-cliché (控八股) & independent-NPC (禁止媚 `{{user}}`) rules.

### `v3.01.2` (`versionCode 3012`) — Flex Row Always Visible in Model Picker

- The「Flex 档位」row now always shows under Thinking Effort in the model picker. On models without Flex it is greyed out with「切换到支持 Flex 的谷歌模型后可用」instead of being hidden, so it can be found at a glance.

### `v3.01.1` (`versionCode 3011`) — Google Flex Tier Toggle

- For Flex-capable Gemini models (native Google endpoint, or `google/*` models on OpenRouter), the model picker and preset settings now show a「Flex 档位」checkbox. Checked, requests carry Flex service tier (official pricing roughly half; responses may be queued and slower) and local cost estimates halve accordingly. Unchecked, nothing changes.

### `v3.01.0` (`versionCode 3010`) — Smart Model Routing, Real Web Grounding & Client Tool Calling

- **Smart model routing (Model Picker → 智能分流)**: pick only a budget tier (low / mid / high) and a judge (cheapest-small-model judgement with local-rule fallback, or local rules only). Each turn the scene (daily / highlight / adult-intimate) is judged from your last message and the previous reply, then a model inside the budget price band and inside your active provider's catalog is used. Adult scenes only trigger under an 18+ rating and automatically avoid GPT-family models. The routed model and reason are recorded on the reply. Manual per-turn overrides (e.g. pure-lock retry) still win.
- **Real web grounding**: a labelled「联网」toggle in the composer (per session, off by default) enables native search — OpenRouter `web` plugin, OpenAI `web_search_preview` on the official endpoint, Anthropic `web_search`, Gemini `googleSearch`, Aliyun Bailian `enable_search`, Zhipu `web_search` tool. Search citations are shown under the reply. Everything is conditional: with the toggle off, request bodies are byte-identical to 3.00.1.
- **Client tool calling (read-only, no key)**: Model-Picker tool toggle enables a bounded multi-round tool loop for OpenAI-compatible endpoints (OpenRouter / OpenAI / relays / domestic Coding-Plan nodes, which share the universal tool path): place search (OpenStreetMap + Google Maps link), route planning (OSRM), weather (Open-Meteo), current date/time, dice rolls, local lorebook & memory-anchor lookup, and a keyless web-search fallback. Tool activity is rendered as a quiet activity strip on the message; nothing is written or deleted.
- Workshop cloud function is unchanged from 3.00.1 (already deployed); the rebuilt deployment package is byte-identical to the live one.

### `v3.00.1` (`versionCode 3001`) — Publish and Play Whole Series

- Publish a whole series from the publish dialog in one posting slot, with a reading order you can adjust.
- The workshop shows a series as a single entry. Add the whole series to your library or start playing from its first card in one tap.
- Series cards imported from the workshop keep their reading order.
- Requires the workshop cloud function to be redeployed; older clouds show a clear message instead of failing.

## v2.x — Multi-Provider Architecture, Sealed Cards & Memory/Director Runtime

### `v2.13.0` (`versionCode 2130`) — Card Series and Workshop Posting Limits

- Group local cards into named series. Open a series to resume its most recent conversation, or expand it to choose another card.
- Replace the storyline editor with series assignment. Existing storylines remain readable by saved chats.
- Limit new Appwrite workshop submissions to one per anonymous account every 48 hours.

### `v2.12.0` (`versionCode 2120`) — Story Direction and Chat Groups

- Save writing guidance for a chat and use it to continue the existing story.
- Branch from a specific message and keep each branch in the character's conversation group.
- Publish to the workshop without an invitation and choose the card's content rating.

### `v2.11.0` (`versionCode 2110`) — Chat Appearance and Workshop Avatars

- Set a local image, fit and intensity per chat, or hide the interface to preview the background.
- Open message details and character avatars. Hold a quick action or use its edit button to customize it before sending.
- Add an avatar to a workshop submission and carry it through download and import.
- Choose Simplified Chinese or English for the main navigation and supported chat, settings and workshop controls.

### `v2.10.2` (`versionCode 2102`) — Workshop Activation

- The Android release connects to the claimed Appwrite Singapore workshop.
- Catalog connection failures no longer appear as an empty search or stale analysis progress.

### `v2.10.1` (`versionCode 2101`) — Workshop Publishing

- Creator Studio publishes tagged cards directly to the configured workshop with an invitation; local export is available in the same dialog.
- Removed the WyvernChat upload shortcut. The publish dialog and community catalog explain when the online workshop is unavailable.

### `v2.10.0` (`versionCode 2100`) — Community Workshop

- Added a community-only discovery feed for owner-managed catalogs, with source checks, search and character-card import.
- Added Appwrite Singapore integration for invited V3 JSON publishing and anonymous browsing, import and reporting. Six distinct anonymous sessions reporting one card within a rolling 24-hour window automatically hide it from the online feed.
- The workshop requires a configured long-lived endpoint. If none is provided, the app shows that the workshop is pending activation.

### `v2.09.0` (`versionCode 2090`) — Interactive Context Preview Editor (Manual + AI Partial Rewrite) & Full AI Tool Billing Badges
- **Direct Interactive Edit & AI Partial Rewrite in Context Preview (`预览` Tab)**:
  - Mapped every assembled prompt block and triggered lorebook hit (`card_profile`, `card_field`, `lorebook`, `lorebook_group`, `persona`, `prompt_block`, `history_message`, `memory_chapters`, `memory_anchors`) to an interactive `editTarget` while keeping Lv.1 sealed sections locked.
  - Clicking any block in the **Context Preview** (`预览`) tab expands an inline editor supporting both **direct manual editing** (with sub-field/entry selector pills) and **streaming AI partial rewrite** (`rewriteContextSnippetWithAi` with quick instruction chips, custom instruction input, and 1-click undo), saving straight back to IndexedDB and refreshing the live context preview immediately.
- **Full Token & Cost Breakdown for Auxiliary AI Tools (`AiUsageBadge`)**:
  - Displayed input tokens, output tokens, cache hit tokens, and exact/estimated cost (with OpenRouter `/generation` billing reconciliation and multi-pass `mergeTokenUsages` aggregation) across **AI Card Polish & Master Blueprint Reshape**, **AI Persona / Character Builder** (per-turn + cumulative total), **Context Preview AI Partial Rewrite**, **Greeting Literary Translation**, **FurryBar → AT AI Migration**, and **AI Incremental Memory Archiving**.

### `v2.08.1` (`versionCode 2081`) — 0% Prompt Cache Root Fix, OpenRouter Reasoning & Grok 4.7/4.6 Presets
- **Fixed 0% Prompt Cache Hit Rate on Claude Sonnet 5.5 / Haiku 5.5 / Opus 5.5**:
  - Split live per-turn `+ANCHOR` micro-details out of the static cache prefix and deferred them to history tail (`depth=0`, AFTER the `history` cache breakpoint), while keeping append-only Long-Term Chapters inside the static prefix so adding new anchors never invalidates either cache breakpoint.
  - Consolidated leading static `system` messages into a single canonical cached system block on OpenRouter + Claude.
  - Fixed OpenRouter `reasoning` payload sending both `effort` and `max_tokens` simultaneously (which caused HTTP 400 and triggered a silent fallback that stripped `enablePromptCaching: false`); fallback retries now preserve `cache_control` (5m ephemeral) unless `cache_control` itself caused the error.
- **OpenRouter Grok 4.7 & Grok 4.6 Quick Presets**: Added `x-ai/grok-4.7` and `x-ai/grok-4.6` directly to the OpenRouter curated model list with exact live `$2 / $0.50 / $6` per-M pricing.
- **Director Pacing Unblocked**: Removed the "推进半步后留白" half-step brake inside built-in director blocks when intimacy pacing is set to `直球破冰` (`direct`) or `深度直写` (`unfiltered`).

### `v2.08.0` (`versionCode 2080`) — Windows Desktop (`.exe`) & Native iOS (`.ipa`) Multi-Platform Release
- **Windows Desktop Client (Setup `.exe` & Portable `.exe`)**: Packaged as a self-contained Electron desktop app embedding the local Hono BFF server (`127.0.0.1:38471` fixed origin for rock-solid IndexedDB persistence across updates, writable `%APPDATA%\Atelier Tavern\data` cache directory, single-instance focus lock, external link routing to system browser, and automatic Windows System Proxy / Clash / VPN inheritance via Chromium `net.fetch` while keeping `localhost`/LAN Ollama direct).
- **Native iOS Runtime & Unsigned `.ipa`**: Implemented a full native Swift `AtelierHttpPlugin` (`ios-native/CapacitorView.swift`) with 100% parity with Android (native `URLSession` HTTP, UTF-8 boundary-safe SSE streaming with live abort, and `Documents/AtelierTavern` export visible directly in iOS **Files** app via `UIFileSharingEnabled`), SwiftUI safe-area framing (`ios-native/App.swift`) for Dynamic Island / Home Indicator, `NSAllowsArbitraryLoads` for LAN Ollama/relays, and custom Atelier Tavern 1024×1024 AppIcon.
- **Unified 3-Platform Release Pipeline (`.github/workflows/build-release.yml`)**: Every `v*` tag push now builds and attaches **Android `.apk`**, **Windows Setup & Portable `.exe`**, and **iOS Unsigned `.ipa`** directly to GitHub Releases.

### `v2.07.1` (`versionCode 2071`) — Quick Upstream Card-Site Links
- Added quick-open external links for **Chub.ai** (`https://chub.ai/search`) and **WyvernChat** (`https://app.wyvern.chat/`) right in the Discover Plaza top bar, plus a direct `去 Chub 登录取 Key ↗` shortcut inside Settings.

### `v2.07.0` (`versionCode 2070`) — 18+ Intimacy Pacing Engine, Anti-Gross Avoid List with ZH Tag Hints & Only-18+ Filter
- **4-Tier Intimacy Progression Pacing (`ModelPickerSheet`)**: Added `慢热拉扯 / 自然顺推 / 直球破冰 / 深度直写 (No Fade-to-Black)` controls for `18+` / `18+ 慎选` sessions, removed refusal-priming wording from adult rating prompts, and dynamically escalated the final trailing Intimate action choice (`亲密破冰` / `高热直推`).
- **Dedicated 18+ Anti-Gross Avoid List (`nsfwAvoidList`)**: Separated extreme-kink filtering (`gore / guro / scat / vore / non-con / ntr / 血腥 / 猎奇 / 排泄 / 吞食 / 肉便器 / 恶堕 / 产卵`) from `12+/16+` SFW blacklists so `18+` allows clean adult Furry cards while blocking gross extremes.
- **Instant Chinese Parenthetical Tag Hints**: Every English word in both the 18+ Avoid List and 12+/16+ Blacklist automatically displays its Chinese meaning in parentheses (e.g. `gore (血腥/肢解)`, `vore (吞食/生吞)`).
- **Discover Plaza `🔥 仅看 18+` Filter & Live Chub Key Verification**: Added one-tap `🔥 仅看 18+` filtering in adult modes and a `测试并保存 Key` live verifier for Chub.ai `CH-...` tokens.

### `v2.06.1` (`versionCode 2061`) — Trailing Choice Archetype Gradient Polish
- Refined 2–6 trailing action choice slot rules: **2 options** = `常规 + 意外`; **3–6 options** ALWAYS pin the final option to **亲密选项** (`3`: 常规/意外/亲密, `4`: 常规/意外/颠覆/亲密, `5`: 常规/常规/意外/颠覆/亲密, `6`: 常规/常规/意外/颠覆/暗线/亲密).

### `v2.06.0` (`versionCode 2060`) — Anthropic Native, 2026-12 Live Models, 2–6 Trailing Action Choices & Mobile UI/IME Fixes
- **Anthropic Official API + 2026-12 Live Model Presets**: Added 1-click **Anthropic Official** (`/v1/messages` with Prompt Caching), updated OpenAI (`gpt-6.2-astra` / `gpt-6.2-astra-pro` / `gpt-6.2-sol`), Google Gemini (`gemini-4-neon` / `gemini-4-hydrogen` / `gemini-4-carbon`), and xAI Grok (`grok-4.7` / `grok-4.6`) presets to real Dec 2026 IDs, and extended `max_completion_tokens` guards to GPT-6.x.
- **Built-in Trailing Action Choices (2–6 Differentiated Options)**: Added toggle + 2–6 option count selector (default 5: 常规×2 / 意外 / 颠覆 / 亲密 / 暗线) right inside the Model Picker Sheet, and fixed blank-line separation parsing for `**选项 1**：...` lists in `regex-pipeline.ts`.
- **Android Soft-Keyboard White-Band Fix**: Set `WindowCompat.setDecorFitsSystemWindows(getWindow(), false)` + `adjustResize` so IME height is never double-counted as a giant blank white area above the keyboard.
- **Custom Apple-Style Selector (`AtelierSelect`) & Overflow Fixes**: Replaced ugly native Android dark `<select>` radio dialogs with frosted glass modal sheets, fixed Filter tab horizontal overflow on mobile, and added auto scroll-to-top when paging in Discover Plaza.

### `v2.05.0` (`versionCode 2050`) — OpenAI / Google Gemini Native / xAI Grok & 18+ Furry Discovery Overhaul
- **Native Google Gemini Protocol (`protocol: "gemini"`)**: Direct AI Studio integration (`x-goog-api-key`, `systemInstruction`, `thinkingConfig`, native SSE thought/text/usage parsing, `/v1beta/models` live discovery, and full 5-category `BLOCK_NONE` safety thresholds to prevent false roleplay refusals).
- **OpenAI, xAI Grok & Custom Relay Quick-Connect**: Added 1-click presets for **OpenAI Official** (auto `max_completion_tokens` & sampling guards for `gpt-5` / `o3` / `o4`), **Google Gemini**, **xAI Grok**, and **Custom OpenAI Relays (OneAPI / NewAPI)**, with live connection + model verification on Save.
- **18+ Adult Furry Discovery Root-Cause Fixes**:
  - Synced Settings `blockNsfw` toggle with site-wide `contentRating` (`18+` / `18+_intense`) and immediately invalidated discover caches on save.
  - Fixed Android `nsfwFlag` wipeout, relaxed 18+ token/tier floors so 600–1,400 token Bara/NSFW Furry cards are preserved, added Pygmalion `onlySensitive` pool + Chub adult queries + optional local `CH-API-KEY` unlock + `18+` card badges and ranking boost.
- **Mobile Settings Polish**: Fixed 2-column quick-provider pill text truncation (`Open...` / `Deep...`) with clean stacked 2-line cards and improved mobile sticky footer wrapping.

### `v2.04.0` (`versionCode 2040`) — Golden Director 3-Mode Engine & Open-Source Release
- Built-in **3-Mode Hidden-Block Director Protocol** (`Smart` / `Golden Slim` / `Raw Card`) directly switchable per conversation from the Model Picker Sheet.
- **0-Token Post-Reply Delta Extraction**: automatically captures 1-step short-term beats and `+ANCHOR / -ANCHOR` micro-detail updates from director blocks without extra API calls.
- Added configurable **Long-Term Archive Step Cadence** (`Manual / 6 / 10 / 15 / 20 steps`) in Model Picker Sheet, prioritizing configured lightweight helper models (`local_ollama` / `openrouter_small`) for incremental archival.
- Published open-source under **GNU AGPL-3.0**.

### `v2.03.0` (`versionCode 2030`) — 3-Layer Anti-Detail-Loss Memory & Android Native I/O
- Introduced the **3-Layer Anti-Detail-Loss Memory Engine**: verbatim recent sliding window (8–20 turns), append-only long-term chapter ledger (zero re-summarization distortion), and Pinned Micro-Detail Anchor Vault (`item_clue`, `promise_hook`, `trait_bond`, `world_state`).
- Added native Android `MediaStore.Downloads` export (`Download/AtelierTavern/`, zero legacy storage permission) and layered Android hardware/gesture back interception.

### `v2.02.1` (`versionCode 2021`)
- Cleaned up Workshop publish modal to focus exclusively on public community distribution.

### `v2.02.0` (`versionCode 2020`) — Lv.1 Sealed Card Protection (`atelier_sealed_v1`)
- Implemented client-side **AES-256-GCM** sealed V3 PNG/JSON card packaging with zero-plaintext IndexedDB storage, read-only Studio lock, and redacted Context Inspector / Raw API JSON preview.

### `v2.01.0` (`versionCode 2010`) — Chat-First Home List & Workshop Tag Filtering
- Refactored landing workflow into a clean AI Chat Home List with pin/sort/preview support.
- Added strict boundary-matched `#atelier-tavern-workshop` tag filtering, pre-publish privacy confirmation, and lossless splitting for ultra-long cards.

### `v2.00.0` (`versionCode 2000`) — Multi-Provider Routing & FurryBar → AT Migration Engine
- Major architectural expansion supporting **OpenRouter**, **DeepSeek**, **Zhipu GLM / DashScope / Volcengine Ark Coding Plans**, **SiliconFlow**, **Kimi**, **MiniMax**, and **Ollama / LM Studio** via dynamic `/models` discovery.
- Added **FurryBar → Atelier Tavern Migration Engine** (streaming AI structured splitting + offline zero-token rule splitter).

---

## v1.x — Local-First Furry Tavern Foundation

- **`v1.10.0`** (`1100`): Full 60fps GPU-accelerated Apple-style spring micro-interactions across panels, drawers, and sheets.
- **`v1.09.1`** (`1091`): Fixed mobile billing popover viewport clipping and rapid parameter-click race condition.
- **`v1.09.0`** (`1090`): Added 5-tier intensity presets (`Pure` → `Extreme`) and extended behavioral fields for AI Persona Generation.
- **`v1.08.3`** (`1083`): Tuned global default `max_tokens` (`8,192` chat / `16,384` generation) with automatic non-destructive preset migration.
- **`v1.08.2`** (`1082`): Added configurable `max_tokens` controls for Persona Generation & Card Polish to prevent 4,096-token truncation.
- **`v1.08.1`** (`1081`): Removed hardcoded setting templates in favor of universal custom worldbuilding options.
- **`v1.08.0`** (`1080`): Built-in AI-assisted Player Persona Generator with live model selection and streaming generation preview.
- **`v1.07.0`** (`1070`): Integrated generalized long-form FurryBar card specification & native chat renderer compatibility.
- **`v1.06.0`** (`1060`): Upgraded mobile header, explicit Player Persona selector modal, and 4 mobile UX refinements.
- **`v1.05.3`** (`1053`): Fixed empty-page pagination in Discover by performing full-pool filtering before strict pagination.
- **`v1.05.2`** (`1052`): Eliminated OpenRouter HTTP 400 (`cache_control` conflict & `ttl: "1h"` fallback retry) and added live streaming progress feedback.
- **`v1.05.1`** (`1051`): Fixed 4 root causes of OpenRouter endpoint failures (`openRouterPureLock` routing & payload validation).
- **`v1.05.0`** (`1050`): Added total-page pagination + jump-to-page, East-Asian/Anthro-weighted curation scoring.
- **`v1.04.1`** (`1041`): Updated OpenRouter quick-pick catalog with latest Claude 5, DeepSeek V4, and Gemini 4 models.
- **`v1.04.0`** (`1040`): Added shared-key OpenRouter quick model grid, Save & Verify connection flow, and Chinese parameter tooltips.
- **`v1.03.0`** (`1030`): Added automatic Chinese translation layer, lightweight helper model semantic filtering/tokenization, and multi-site discovery (WyvernChat, Chub, Pygmalion).
- **`v1.02.1`** (`1021`): Removed direct Anthropic presets & bundled demo cards; refined Android status bar insets.
- **`v1.02.0`** (`1020`): Added real-time OpenRouter balance lookup and one-tap provider billing/top-up links.
- **`v1.01.0`** (`1010`): Implemented OpenRouter prompt-cache anti-drift alignment and per-turn real cost & cache savings accounting.
- **`v1.00.0`** (`1000`): Initial standalone local Android APK — Capacitor native HTTP/SSE bridge, hidden-block & Shadow DOM renderer, unlimited Creator Studio, and local multi-character group chat.
