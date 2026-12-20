# 开发指南

本文档面向**要改代码**的人。构建打包见 [BUILD.md](BUILD.md)，功能说明见根 [README](../README.md)。

---

## 项目结构

```
AgentWorlds/
├─ app/                          # 游戏本体（HTML/CSS/原生 ESM，无 bundler）
│  ├─ index.html
│  ├─ styles.css
│  └─ js/
│     ├─ main.js                 # 应用装配：状态、标签页、事件绑定
│     ├─ boot-errors.js          # 启动期全局错误捕获（先落盘再提示）
│     ├─ engine/                 # 纯逻辑层（37 个模块，不碰 DOM）
│     ├─ ui/                     # 渲染层（8 个模块，直接操作 DOM）
│     └─ worldviews/             # 6 套内置世界观包
├─ main.js / preload.js          # Electron 主进程 / 预加载桥
├─ assets/                       # 音乐、图标（同步进两端）
├─ android/                      # Android WebView 壳（Kotlin + 本地静态服 + awHost 桥）
├─ scripts/                      # 构建、同步、24 项冒烟测试
├─ docs/                         # 文档
└─ runtime/                      # Electron 发行版（不入库，构建产物）
```

### 分层约定

| 层 | 位置 | 规则 |
| --- | --- | --- |
| **引擎层** | `app/js/engine/` | 纯函数、不碰 DOM、可单元测试。所有状态变更在此发生 |
| **UI 层** | `app/js/ui/` | 只负责渲染与事件绑定，业务逻辑调 engine |
| **世界包** | `app/js/worldviews/` | 声明式配置（词表/数值/地图/规则），不含逻辑 |

新增功能优先放在 `engine/`，UI 只做展示。

### 核心模块

| 模块 | 职责 |
| --- | --- |
| `state.js` | 存档读写、迁移、全局偏好、密钥库 |
| `event.js` | **回合循环**（核心状态机）：调用 LLM → 解析 → 落库 → 检查寿元/器物 |
| `changes.js` | 解析并应用 AI 返回的 `changes`（唯一数据变更入口），含各类上限 |
| `prompt.js` | 组装系统提示词（状态注入、上下文裁剪） |
| `llm.js` | LLM 调用（chat / response 双协议、流式、重试） |
| `providers.js` | 服务商预设（10 家） |
| `i18n.js` | 四语文案（简 / 繁 / 英 / 日） |
| `npc-memory.js` | NPC 档案索引、好友年龄推进、**人生线**触发 |
| `progression.js` | 境界、寿元、战力 |
| `party.js` | 同伴同行、切磋、冷却 |
| `map.js` | 地图、移动、旅行天数 |
| `inventory.js` / `equip.js` | 背包、装备 |
| `quests.js` | 委托任务 |
| `marriage.js` | 婚姻关系 |
| `dao.js` | **道途与意境**（玩家倾向累计 / 消退） |
| `artifact.js` | **器物侵蚀**（认主 / 承载 / 温养 / 反噬） |
| `legacy.js` | **跨世界残留**（前世因果） |
| `board.js` | **生涯榜**（跨存档永久记录） |
| `biography.js` | **往生录**（八笔法 × 五卷） |
| `edit.js` | 玩家修正入口（移出名录 / 丢弃 / 删地点 / 修正境界） |
| `errors.js` | 报错分类与友好文案 |
| `worldpack.js` | 世界包 schema 校验 |
| `custom-packs.js` | 自定义世界包存取 |
| `book-ingest.js` / `book-web.js` | 整本抽样考据 / 联网补充 |

---

## 回合循环（数据流）

一次玩家输入经过这些环节：

```
玩家输入
  ↓
runEventTurn(S, EV, userContent)          event.js
  ├─ 并发闸 EV._busy
  ├─ 打快照（回滚用，整轮 S 深拷贝）
  ↓
callLLM(...)                              llm.js
  ↓
解析 JSON → extractGameJSON               event.js
  ├─ 失败 → recoverChangesFromLLM（补写）
  ├─ 再失败 → inferLite（正则兜底抽取钱币/赠物）
  ↓
applyChanges(S, changes)                  changes.js  ← 唯一数据变更入口
  ↓
tickArtifacts(S)                           artifact.js（器物温养/反噬）
maybeTriggerLifeEvents(S, delta)           npc-memory.js（人生线）
checkLifespan(S, EV)                       event.js（寿元 → 死亡判定）
  ↓
渲染（refreshAll）                         main.js → ui/render.js
```

### 几个关键约束

- **`applyChanges` 是唯一数据变更入口**：不要让其他模块直接改 `S.inventory` / `S.money` 等，否则绕过上限与校验
- **失败要回滚**：`rollbackTurn` 整轮撤销，`rollbackStateKeepText` 只撤状态保留正文
- **AI 可能跳时间**：单回合 `age_days` 上限 3650 天（10 年），任何按时间触发的逻辑都要考虑这个跨度
- **提示词有体积上限**：背包 40 / 任务 8 / 好友 8–12 / 事件末 3+5 条，加新注入项时注意总量

---

## 脚本

### 构建与同步

| 命令 | 作用 |
| --- | --- |
| `npm start` | 同步 `app/` → `runtime/resources/app/`，并拉起 Electron |
| `npm run sync` | 仅同步资源，不启动 |
| `npm run rebuild:runtime` | 重建 `runtime/`（可用 `AW_ELECTRON_ZIP` 指定本地 zip） |
| `npm run build:launcher` | 编译 Windows 启动器壳 |
| `node scripts/sync-android.js` | 同步 `app/` → `android/app/src/main/assets/www/`（Gradle 会自动调，一般不用手动） |
| `node scripts/sync-android.js --check` | 只检查差异，不写入（CI 用） |

### 测试

```bash
# 全跑（24 项）
for s in $(node -e "console.log(Object.keys(require('./package.json').scripts).filter(k=>k.startsWith('smoke:')).join(' '))"); do npm run $s; done
```

| 测试 | 覆盖 |
| --- | --- |
| `smoke:engine` | 六世界包加载与基本流程 |
| `smoke:changes` | `applyChanges` 全字段、赠与识别、好友上限、提示词截断 |
| `smoke:event` | 推演回滚（深拷贝隔离、快照覆盖、失败路径） |
| `smoke:edit` | 玩家修正入口（软删除/恢复/绝交/丢弃/删地点/境界） |
| `smoke:life` | 人生线（节点触发、单回合上限、一生上限、保底、三时间来源） |
| `smoke:bio` | 往生录（八笔法、五卷兜底、文本导出、寿元三阶段） |
| `smoke:roles` | 模型分工（索引解析、无效回退、三角色独立） |
| `smoke:dao` | 道途与意境（开启/延续/上限/消退/提示词注入） |
| `smoke:artifact` | 器物侵蚀（承载门槛、认主折减、温养衰减、反噬） |
| `smoke:legacy` | 跨世界残留（追加/上限淘汰/沉淀/提示词/认领） |
| `smoke:errors` | 报错分类（十类识别、优先级、未归类保原文） |
| `smoke:npcname` | NPC 防重名（序号后缀、地图人物、已移出） |
| `smoke:context` | 上下文精简（两种模式注入条数、提权规则） |
| `smoke:board` | 生涯榜（持久化、只增不减、四赛道独立） |
| `smoke:share` | 分享图（CJK 换行、排版数据、非浏览器报错） |
| `smoke:render` | **DOM mock 跑 9 个 render 函数**，抓未定义变量/空引用 |
| `smoke:keys` | 密钥配置归一化与写入 |
| `smoke:npc` / `smoke:quest` / `smoke:party` / `smoke:chars` | 各子系统 |
| `smoke:book` | 整本抽样考据 |
| `smoke:llm` | LLM 端点连通性 |
| `smoke:stage` | **Electron 端到端**：打包 stage 目录、启动、校验 SMOKE_UI |

> `smoke:stage` 会自动清掉 `ELECTRON_RUN_AS_NODE`。该变量由父进程（WorkBuddy 等 Electron 应用）设置时，会让 Electron 退化成纯 Node 模式，表现为 `--no-sandbox` 报 `bad option`、app 完全不加载。

---

## 开发约定

### 代码风格

- 原生 ESM（`import` / `export`），无 bundler、无 TypeScript
- 中文标点（`，。！？`），引号用中文弯引号
- 引擎层不碰 DOM，UI 层不调外部 API

### 多语言（重要）

文案在 `app/js/engine/i18n.js`，**四套语言必须同步**：

| 语言码 | 语言 |
| --- | --- |
| `zh-CN` | 简体中文（基准） |
| `zh-TW` | 繁體中文 |
| `en` | English |
| `ja` | 日本語 |

新增/修改文案时，四处都要改。校验方式：

```bash
node --input-type=module -e "
import fs from 'fs'
const src = fs.readFileSync('app/js/engine/i18n.js','utf8')
const re = /^  '([a-z]{2}(?:-[A-Z]{2})?)': \{$/gm
let m, marks = []
while ((m = re.exec(src))) marks.push({ lang: m[1], i: m.index })
const blocks = marks.map((s, k) => {
  const e = k + 1 < marks.length ? marks[k+1].i : src.length
  return { lang: s.lang, keys: new Set([...src.slice(s.i, e).matchAll(/^    ([A-Za-z0-9_]+):/gm)].map(x => x[1])) }
})
const base = blocks.find(b => b.lang === 'zh-CN').keys
for (const b of blocks) {
  if (b.lang === 'zh-CN') continue
  const miss = [...base].filter(k => !b.keys.has(k))
  console.log(b.lang, '缺失', miss.length, miss.slice(0, 10).join(', '))
}
"
```

### 存档兼容

`S`（存档对象）新增字段时：

1. 在 `state.js` 的 `newGame()` 里给默认值
2. 在 `migrateSave()` 里处理旧存档（缺失字段补默认）
3. 字段要能被 JSON 序列化（不要放函数、DOM 节点、循环引用）

### 不入库的目录

| 目录 | 说明 |
| --- | --- |
| `runtime/` | Electron 发行版，`npm run rebuild:runtime` 生成 |
| `android/app/src/main/assets/www/` | Android 资源副本，`sync-android.js` 生成 |
| `dist-release/` | 打包产物 |
| `.smoke-stage/` | stage 冒烟的临时目录 |

### 提交前检查

```bash
# 1. 语法
for f in $(find app -name "*.js" -not -path "*/node_modules/*") main.js preload.js; do node --check "$f"; done

# 2. 全量测试
# （见上文「测试」）

# 3. i18n 四语对齐
# （见上文「多语言」）
```
