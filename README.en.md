<div align="center">

# LvJie (旅界)

**AI-driven multi-world open-world text adventure**

[简体中文](README.md) · [English](README.en.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20Android-blue.svg)](https://github.com/Fly143/LvJie-WanJie/releases)
[![Release](https://img.shields.io/badge/release-v0.5.6-blue)](https://github.com/Fly143/LvJie-WanJie/releases)
[![Electron](https://img.shields.io/badge/Electron-43-47848f.svg)](https://www.electronjs.org/)

Pick a world — Xianxia / Xuanhuan / Wuxia / Workplace / Apocalypse / Western Fantasy — plug in your own LLM API, and play a story that writes and updates game state in real time.

</div>

---

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Getting started](#getting-started)
- [API setup](#api-setup)
- [Custom worlds](#custom-worlds)
- [Worlds](#worlds)
- [Documentation](#documentation)
- [Notes](#notes)
- [License](#license)

---

## Features

**Worlds & storytelling**
- Six complete world packs: level tables, currencies, scene actions, advancement verbs, theme skins, AI house rules
- **Custom world packs**: import JSON, or generate a draft from a book title / setting via AI (Welcome → "🛠 Custom World")
- Event loop: actions / options / free text → JSON `changes` auto-applied (money, progress, items, map, companions, quests)
- Four adjustable AI play-styles: Cheat / Generous / Normal / Hard (tunes judgment strictness and reward generosity)

**Long-term play**
- **Life events**: companions experience major life events over their lifetime (gratitude / vendetta / contest / marriage / inner demon), up to 8 per life
- **Biography**: when lifespan runs out, a biography is written in eight styles across five volumes, exportable as text or a share image
- **Paths & moods**: consistently acting on a principle opens a path; stop practicing it for 40 years and it fades
- **Artifact erosion**: equipment has bond / burden / nurture / backlash dimensions — powerful artifacts carry a price
- **Cross-world legacy**: unfinished business from a previous world follows you into the next
- **Career records**: permanent stats that survive save deletion (highest realm / longest life / most companions / most paths)

**Companions**
- Invite companions to follow you across locations; a party panel shows power, days together and recent notes
- Once-per-day "spar & talk"; companions age as game days pass
- Character memory: companions and scene NPCs persist; named lookups inject dossiers on demand

**Other**
- Bring your own model: Base URL + API Key + model; **chat** / **response** protocols
- **Model roles**: assign different keys to narration / chronicling / world generation (strong model for prose, cheap one for worldgen)
- Pull model lists from `GET {Base URL}/models`
- Background music: mp3 and **MIDI** (Web Audio synthesis)
- Streaming chat; per-turn value circuit breaker; export / import save JSON (keys excluded)
- Per-world save slots; switching worlds loads that world's save
- **UI languages**: 简体中文 / 繁體中文 / English / 日本語
- API keys stored encrypted (Desktop safeStorage / Android Keystore), never inside save files
- **Player correction tools**: remove companions, drop items, delete places, fix realms when AI output is wrong

## Screenshots

<p align="center">
  <img src="docs/screenshots/pc-scene.png" width="32%" alt="Scene & actions" />
  <img src="docs/screenshots/pc-map.png" width="32%" alt="World map" />
  <img src="docs/screenshots/pc-story.png" width="32%" alt="Story generation" />
</p>

## Getting started

### Windows

Download `LvJie-*-win-x64.zip` from [Releases](https://github.com/Fly143/LvJie-WanJie/releases), **unzip it completely**, then double-click **`AgentWorlds.exe`**.

> Two executables is expected:
> - `AgentWorlds.exe` (a few KB) = **launcher shim**: starts normally, and if it exits within a few seconds (Chromium sandbox init fails in some restricted/remote sessions, killing the process before any game code loads), it retries once with `--no-sandbox` — so **double-clicking always works**
> - `AgentWorlds-core.exe` (200+ MB) = the actual Electron binary (official build, renamed). **Do not double-click this one** — it needs `--no-sandbox`, which is exactly what the shim handles.
>
> First run may show "Windows protected your PC": click "More info → Run anyway" (unsigned build).

### Android

Download `LvJie-*-android.apk` from [Releases](https://github.com/Fly143/LvJie-WanJie/releases) and install it, then open **旅界**.

> If signatures differ from an already-installed build, uninstall the old app first (in-app saves are removed — export first from Settings if you need them).

### Linux / dev machine (no packaging)

```bash
npm install
npx electron .
```

(`electron` is a dev dependency only; the game itself is native ESM with no bundler.)

## API setup

> ⚠️ **You need your own API key.** This project runs no proxy channel — every model call goes directly from your key to the upstream provider.

In Settings, choose **Custom** and fill in:

1. **Protocol**
   - `chat` → `POST {Base URL}/chat/completions`
   - `response` → `POST {Base URL}/responses`
2. **Base URL**, **model name**, **API Key**
3. Optionally hit **Refresh models** (`GET {Base URL}/models`) to list what the endpoint supports
4. Hit **Test connection** (shows latency and the model's reply)
5. Hit **Save & use**

Multiple profiles can be saved and switched between. Keys are stored via the platform secure store when available and **never written into save JSON**.

### Model roles

Below the "Saved" panel you can assign a different key to each role:

| Role | Used for | Suggestion |
| --- | --- | --- |
| Narration | Main prose | Quality first |
| Chronicling | Summaries, biography | Cheap & fast |
| World generation | Map, places | Cheap & fast |

"Follow current" matches the main key (default).

### One-tap provider presets

The **Custom** panel starts with presets for common providers. One tap will:

1. fill protocol / Base URL / model / display name
2. expand that provider's **step-by-step instructions** (which site to open, what to click, where to paste, how to choose a model)
3. show the key page URL in a read-only field for easy copying

| Kind | Provider | Base URL | Default model | Get a key |
| --- | --- | --- | --- | --- |
| **Free tiers** | **iFlytek Spark** (free `lite` tier) | `https://spark-api-open.xf-yun.com/v1` | `lite` | https://console.xfyun.cn/services/cbm |
| | **Zhipu GLM** (free `glm-4.7-flash`, **needs a non-zero balance**) | `https://open.bigmodel.cn/api/paas/v4` | `glm-4.7-flash` | https://open.bigmodel.cn/usercenter/apikeys |
| **Other mainstream providers** | Xiaomi MiMo | `https://api.xiaomimimo.com/v1` | `mimo-v2.6-flash` | https://platform.xiaomimimo.com/#/console/api-keys |
| | DeepSeek | `https://api.deepseek.com/v1` | `deepseek-flash` | https://platform.deepseek.com/api_keys |
| | Qwen (Tongyi Bailian) | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` | https://bailian.console.aliyun.com/?apiKey=1 |
| | Moonshot Kimi | `https://api.moonshot.cn/v1` | `kimi-k2.6` | https://platform.moonshot.cn/console/api-keys |
| | Doubao (ByteDance Ark) | `https://ark.cn-beijing.volces.com/api/v3` | `doubao-2.0-pro` | https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey |
| | SiliconFlow | `https://api.siliconflow.cn/v1` | `Qwen/Qwen3-8B` | https://cloud.siliconflow.cn/account/ak |
| | SenseNova | `https://api.sensenova.cn/compatible-mode/v2` | `SenseChat-5` | https://platform.sensenova.cn/ (then "API Key" in the left menu) |
| | Tencent Hunyuan (TokenHub) | `https://tokenhub.tencentmaas.com/v1` | `hy3` | https://console.cloud.tencent.com/tokenhub/apikey |

> In the app, the **free tiers (iFlytek Spark, Zhipu GLM)** carry a detailed free-tier walkthrough: which model is free, whether you need to top up, and how much (e.g. **Zhipu's free Flash tier requires a non-zero balance** — a zero balance returns "insufficient balance"; add any small custom amount via "Finance/Recharge", since the balance is only a gate and free models don't consume it). Every other provider keeps the four standard steps: open the key page → create and copy the key → paste into "API Key" → "Test connection". Quotas follow each vendor's announcements.

## Custom worlds

Welcome screen **🛠 Custom World**:

1. **From a work**: title + setting brief (optional level list) → AI draft
2. **Full novel**: upload / paste TXT; sample beginning / middle / end chapters → merge lore → draft
3. **Web research**: prefer accessible wikis, optional fallbacks; or paste setting-page URLs
4. **NPC seeds**: pick main characters from research → 8–12 dossier-backed `map.people` entries
5. **Paste JSON**: validated against `worldpack.js` before save
6. Custom worlds appear on the welcome screen with their own save slots; exportable as JSON

## Worlds

| Pack | Advance | Progress | Sample actions |
| --- | --- | --- | --- |
| Xianxia | Breakthrough | Cultivation | Travel, hunt demons, meditate |
| Xuanhuan | Realm break | Spirit power | Explore, challenge, breathe |
| Wuxia | Refine | Inner force | Roam the jianghu, spar, circulate |
| Workplace | Promote | Rep / XP | Negotiate, network, seek chances |
| Apocalypse | Evolve | Evo points | Scavenge, hunt, stand watch |
| Western Fantasy | Rank up | Mana / XP | Adventure, slay, contemplate |

## Documentation

| Document | Contents |
| --- | --- |
| [docs/BUILD.md](docs/BUILD.md) | Build guide: requirements, Windows / Android packaging, artifact verification, versioning |
| [docs/DEVELOPING.md](docs/DEVELOPING.md) | Developer guide: layout, core modules, turn loop, scripts, tests, conventions |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Development roadmap |
| [CHANGELOG.md](CHANGELOG.md) | Release notes |

## Notes

- Progress is stored per world in localStorage; clearing site / app data loses saves
- API keys are stored separately and survive deleting a single world save
- Stories are AI-generated and may contain fiction or errors
- You need your own API key; all calls go directly to the upstream provider

## License

[MIT](LICENSE) © Fly143
