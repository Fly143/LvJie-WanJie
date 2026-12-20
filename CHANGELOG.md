# Changelog

本项目版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)，记录格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)。

All notable changes to this project will be documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed
- **移除内置免费通道（OpenCode Zen 免费档）**：上游已收紧为仅限官方客户端使用——按原指纹方案复刻请求，10 个免费模型全部返回 429 `FreeUsageLimitError`，无指纹裸请求同样被拒，属网关层统一拒绝，指纹伪装彻底失效。删除 `app/js/engine/zen.js`、`scripts/smoke-zen.mjs` 与 `smoke:zen`；`llm.js` 的 `callLLM` 简化为直接单次调用；设置面板从四 tab 改为三 tab（服务商预设 / 已保存 / 自定义接口），默认落地改为「有自定义配置→已保存，否则→服务商预设」；四语 i18n 删除 zen 文案并新增 `builtinRemoved` 下线提示；`state.js` 新增 `stripRetiredBuiltinKeys` 等，启动时清洗旧存档里的 zen 配置并提示一次
- **移除服务商预设「书生（Intern-AI）」**：预设从 11 家减为 10 家；随之无预设使用 `noJsonMode`，该机制（`providers.js` 的函数与 `llm.js` 的判断）一并移除，端点不支持 `response_format` 时仍由既有的 4xx 重试兜底

## [0.5.6] - 2026-10-02

### Changed
- **启动提示更短**：「欢迎来到《…》」与「已启用内置免费通道」由 6s / 3.8s 统一缩短为 2.5s

## [0.5.5] - 2026-10-02

### Fixed
- **到达新处所**（如演武场）必须写 `new_locations` + `move_to`，不得塞进当前地点 interactables
- **城内子地点**（镖局等）勿拷贝母城 interactables（如洛阳城的醉仙楼）
- 修提示词反引号破坏模板导致的语法错误

## [0.5.4] - 2026-10-02

### Fixed
- **剧情生成后的「未知生物 / 未知」**：无名 beast/交互不再入库；旧档加载时自动清洗占位；场景侧再过滤一层
- **同名地点合并**：`new_locations` 写到已有地点时合并 beasts/交互；`modify_locations` 支持补 beasts/交互
- 提示词明确要求 beasts/交互必须有 `name`（beasts 还须 realm/power/drops）

## [0.5.3] - 2026-10-02

### Changed
- **欢迎页设置对齐场景页**：语言 / AI 风格 / 性别 / 对话轮数 / 完整背景音乐（含本地导入）/ API / 帮助；存档导入导出与重置仍只在场景页
- **有剧情事件时只保留一个「自由行动」输入框**（隐藏场景侧重复框）

### Docs
- README「运行」补充 Android 安装说明；游戏画面改为桌面端三图

## [0.5.2] - 2026-10-02

### Fixed
- **打开即报 Script error**：Android 注入 `awHost.save` 时 JS 括号不配对，导致启动横幅报错（与内置模型无关）

## [0.5.1] - 2026-10-01

### Changed
- **流式不再限时**：等上游主动结束；仅手动取消才中断（原先首字数秒/总时长超时会降级成整段非流式）
- 中文界面场景按钮恢复世界观带皮文案（含表情）；随包提供 启动游戏.cmd
- README 增加游戏截图展示

## [0.5.0] - 2026-10-01

### Added
- **完整多语言**：英/繁缺失界面键补齐；场景行动 `act_*` 四语言；帮助文案繁/英/日
- **欢迎页设置对齐游戏内**：性别、对话轮数、背景音乐等全局偏好
- **已保存 / 内置测连**：真实请求测连；内置拆成「刷新模型列表」与「测试连接」
- **Android 导出存档**：原生写入 `Download/AgentWorlds/` 并回报路径，失败不假成功
- 模型选择服务商同款弹层；刷新不预填模型名

### Fixed
- 技艺未学不显示；修仙/玄幻先凡人再入境
- 预设按钮与教程错位；测连空回复不再用列表接口冒充成功
- 同伴页邀请同行 `ui` 未定义崩溃

## [0.4.0] - 2026-09-30

### Added
- **内置免费通道（开箱即用）**：没有任何 API 配置时，启动会自动拉取上游免费模型名单并逐个探测，取第一个可用的作为默认，无需自备 Key
  - 调用失败（403/426/429 等）自动切换到下一个免费模型，并就地更新配置，下一轮直接用新模型
  - 免费名单由上游随时更换，故**每次启动重新拉取名单**
  - **API 设置改为四个 tab**：「内置免费 / 服务商预设 / 已保存 / 自定义接口」——内置免费面板可挑选探测到的免费模型、重新探测、一键启用；服务商预设用下拉一键快填；已保存只列玩家自己添加的接口（可编辑、删除、切换选用，内置通道不占位）；自定义接口是空白新增表单。**已有自己 Key 的用户不会被覆盖**
  - **服务商预设（含申请引导）**：用**下拉框**选择（不再把按钮全部铺开），覆盖国内主流 11 家：**书生（Intern-AI）**（官方长期免费）、**讯飞星火（Spark）**（`lite` 档免费）、**智谱（GLM）**（免费 Flash 档，需账号有余额）、**小米（MiMo）**、**深度求索（DeepSeek）**、**通义千问（Qwen）**、**月之暗面（Kimi）**、**豆包（Doubao）**、**硅基流动（SiliconFlow）**、**商汤日日新（SenseNova）**、**腾讯混元（Hunyuan）**。选中后自动填好协议、Base URL、模型、备注名，并展开该家的**分步申请说明**（打开哪个网址 → 点哪个菜单 → 复制什么 → 粘到哪个输入框 → 怎么选模型）与申请地址只读框；端点与模型名均按各家官方文档核对（2026-09），拿不准的不收录
    - 书生（Intern-AI）：登录 `https://sso.openxlab.org.cn/login` → API 控制台 `https://internlm.intern-ai.org.cn/api/access-token` 生成 token（只完整显示一次、有效期 6 个月）→ 粘到「API Key」（无需手加 `Bearer`）→ 模型默认 `intern-latest`（自动指向最新版），预设另给 `intern-s2` / `intern-s1-pro` / `intern-s1` / `intern-s1-mini` / `internvl-latest` 下拉，「刷新模型列表」调用官方 `/api/v1/models` 可拉取整个书生系列；该端点**不支持 `response_format`**，应用自动跳过该字段（靠提示词合同 + 补写链兜底）
    - 免费三家：**书生（Intern-AI）**、**讯飞星火（Spark）**（`lite` 档免费）、**智谱（GLM）**（官方定价页标「免费」，但要求账号有余额，教程写明去「财务/充值」用自定义金额充一点点即可，并说明余额只当门槛、用免费模型不扣）；智谱已下线模型 `glm-4.5-flash` 换为当前的 `glm-4.7-flash`
    - 教程详略：只有**免费三家**写细——免费的是哪个模型、要不要充值、充多少；其余家只保留标准四步（打开申请页 → 创建并复制 Key → 粘到哪里 → 测试连接），不谈免费政策
    - 模型名不写死：**深度求索（DeepSeek）** 标为「自动挑最新」——粘好 Key 后拉官方模型列表并选中最新的 flash 档（有 `created` 按时间、否则按版本号）；玩家手填的模型（如 pro）在刷新列表时**不会被覆盖**
  - **测试连接**：自定义面板新增按钮，按当前表单发一次最小请求验证地址/密钥/模型（未填模型时退化为拉取模型列表），显示耗时与模型回话或具体错误；内置面板的「通道自检」同理
  - **额度提示（100 次/天）**：上游免费档为 100 请求/天（次日重置，且**按 IP 共享**——不校验 Key 时上游只能按 IP 认人）。超限时上游返回 429 `FreeUsageLimitError`，现在会分类识别并在剧情框红字 + 弹窗明确说明「今日额度已用完、本机今日已用 N 次、可改用自己的 API Key 或等次日」，不再中途莫名失败；短时限流（429 rate limit）给出区分提示
  - **两处额度提示**：欢迎页显示「内置免费通道：上游额度约 100 次/天，次日重置，按 IP 共享，仅供参考 · 本机今日已用 N 次」；API 设置的「内置免费」面板顶部有额度提示框（含「用完可在自定义里填自己的 Key」的建议）
  - **省额度**：`GET /models` 不消耗对话额度，所以**每次启动都拉一次最新免费名单**（打开「内置免费」面板时若名单为空或超过 5 分钟也会补拉）；**模型列表完全来自探测结果，代码里不写死任何模型清单**——探测不到就如实报「免费名单拉取失败：…」并让稍后重试，不会拿兜底清单充数。只有「名单发生变化（免费模型轮换）」或「上次可用模型已不在名单里」时才做连接测试，名单没变就直接沿用——手动「通道自检」始终强制测试。额度错误时不再逐个换模型重试（同一额度下无用）
  - 上游只接受流式请求：非流式调用会在客户端把 SSE 聚合回 JSON；同时用 `tool_choice:"none"` 压住上游强制的工具定义，保证游戏的正文/JSON 契约不被工具调用污染
- **欢迎页「设置」入口**：把 语言 / API / 帮助 收进欢迎页的 ⚙️ 设置（与游戏内设置同源），选完语言即时生效
- **下拉框改用应用内自绘控件**：原生 `<select>` 在 Android / WebView 里展开的是系统弹层（白底、系统字体、单选圆圈），与暗色主题不搭；现在统一为应用风格的选择弹窗（暗底、当前项高亮 + ✓）
- **桌面端可双击启动**：Electron 33 → 43（官方发行版）；新增几 KB 的启动器 `AgentWorlds.exe`——先正常启动，若几秒内退出（部分受限/远程会话里 Chromium 沙箱无法初始化，官方原版 electron.exe 会在加载应用代码前崩溃）则自动补 `--no-sandbox` 重试；真正的主程序为 `AgentWorlds-core.exe`
- **单实例锁自愈**：启动前清理异常退出残留的 Singleton 锁，改用自维护 pid 锁判断是否真有实例在跑；Chromium 锁不可用时**降级继续启动**，不再出现「双击没反应」
- `smoke:zen` 回归脚本（176 例，含 `AW_ZEN_LIVE=1` 真实联网探测）

### Notes
- 内置通道通过注入客户端指纹工作，属**实验性**：上游调整校验即可能整体失效，届时会提示改用自己的 API Key

## [0.3.0] - 2026-09-30

### Added
- **同伴同行**：同伴页可「邀请同行 / 结束同行」。同行者随你移动（旅行时自动跟随并切换到新场景），始终出现在当前场景人物表里，卡片显示「同行中」；行踪不明的同伴也可邀请，明确在别处的则要求同场景
- **队伍栏**：同伴页顶部新增「队伍」区，显示队伍战力、成员档位/战力/好感/同行天数/最近近况，可直接切磋交流或结束同行
- **队伍战力**：同行者按配合系数（0.6）计入总战力，并出现在人物页战力明细的「同伴」一项；伴侣已计入关系加成，不重复计
- **每日互动**：「切磋交流」每人每天一次，+2 好感（同步到关系网）并写入近况；按钮显示「今日已互动」
- **解除同行**：结束同行时可选「留在原地」或「返回原处」（邀请时记住出发点，行踪不明者无出发点、只留在原地）；队伍栏另有「解散全队」，可让全员各自返回原处
- **状态随天数推进**：已结识 NPC 的年龄随游戏天数自动增长（旅行与 AI 推进时间都会带上），未知年龄保持未知、不凭空生成
- **同伴近况**：`f.history` 此前只建字段、无人写入（提示词里的「近期交谈」永远是空的）——现在交谈、记忆更新、同行起止、切磋都会自动累积近况（去重、上限 50 条，兼容旧档对象格式），并注入提示词与按需档案
- 提示词新增【同行者】块：同行者必须与玩家同场景、随行且不得凭空消失，并给出队伍合力，要求写战斗时把同行者算进去；同行状态由界面切换，模型不得直写 `party`

### Changed
- `changes.friends` 的 `mem` 更新同时写入近况，AI 侧人物状态与「近况」栏保持一致

## [0.2.1] - 2026-09-30

### Fixed
- API 设置：切换已保存配置后点「保存并选用」会回到原来那条 —— 弹窗打开后表单没有跟着切换走，保存时按旧表单内容匹配并把选择改了回来；现在切换即同步表单，且表单未改动时只切换选用、不再重复写库
- API 设置：手机窄屏下「已保存 · 不显示」被压成一字一行（竖排）、卡片拥挤 —— 改为两行结构 + `nowrap`/省略号，备注名与模型名过长自动截断（无头排版校验：修复前 6×125px 竖排 → 修复后 81×18px 横排）
- 配置匹配忽略 Base URL 结尾斜杠、兼容旧 `style` 字段，避免同一配置被存成重复条目

### Added
- `smoke:keys` 回归脚本：配置切换/匹配判定 18 个用例
- `scripts/ui-layout-check.js`：用系统 Edge 无头渲染，量化校验窄屏排版（含复刻旧样式的对照组）

## [0.2.0] - 2026-09-30

### Added
- 剧情数据补写链：LLM 回合缺少 JSON 数据块时自动恢复（AI 恢复抽取 → 正则兜底 → 仅保留正文），连续缺块上限 2 轮强制收束事件；设置中关掉轮数上限则完全不限
- 设置新增文案（i18n）导出 / 导入 / 重置

### Fixed
- 赠与「到手了吗」判定：仅条件许诺、征询意见、展示观看、明确拒绝的物品不再写入奖励（「若你赢了便送你」「推到你面前要不要」「婉拒没接」均不入包，推辞后收下正常入包）；宁可漏记不误记
- 补写链正则兜底接入同一到手判定，杜绝「提到没给」的物品被写成奖励
- 存档导出统一到 `文档/AgentWorlds/` 目录；轮数上限弹窗文案修正

## [0.1.0] - 2026-09-29

### Added
- 「开挂」AI 风格真实生效：移除 `cheatUnlocked` 死门槛，四档风格（开挂/慷慨/正常/艰难）全部按设置生效
- 冒烟脚本体系：`smoke:engine/book/chars/npc/quest` 五连 + `smoke:llm` 端点探测 + `smoke:stage` 启动探测

### Changed
- 版本号规范固定为三段式 `主.次.补丁`，不再使用四位版本；0.1.0 作为「安全加固完成」里程碑基线
- 一次性迁移脚本归档不再入库（本地留存于 `scripts/migrations-archive/`）

### Security
- main.js 五项安全加固：fetchChecked 逐跳校验、资产读取双白名单、跨域敏感头剥离、safeStorage 密钥持久化、SSRF 防护
- 世界包导入原型污染防护（`__proto__` / `constructor` 键过滤）

### Fixed
- 数值通道 NaN 防御；relType 与婚姻状态解耦；toast / i18n 转义修复
- 引擎稳定性批修：空指针防御、changes 单轮熔断、流式超时

## [0.0.7.1] - 2026-09-28

### Fixed
- 选项去掉重复序号，不再显示「1. 1.xxx」

## [0.0.7] - 2026-09-28

### Added
- 婚姻：末世开启；取向（不限/女/男）；求婚成功/婉拒均走 AI 剧情
- NPC 年龄（age_days）与展示；求婚确认改应用内弹窗
- 货币四档（下/中/上/极品）：修仙灵晶、玄幻灵石、武侠西幻金银铜、现代元、自定义原设定
- 付款高抵低 1:100 并找零；极品持有后才显示；不自动进位
- BGM 全局偏好持久化；多 API Key 按协议分条保存

### Fixed
- Response 流式过滤思考链；chat 连续轮 JSON 回放防丢数据块
- MIDI 安卓播放（asset.read 回退 + 本地服 URL 解码中文文件名）
- 生成剧情滚回整页顶部；render ageLabel 导入崩溃

## [0.0.6] - 2026-09-28

### Added
- 自定义世界生成可视化进度：步骤状态 / 计时 / 失败标红 / 长任务心跳
- 生成失败可从断点续接（缓存设定圣经与出包上下文）
- 联网补充扩展：萌娘相关页、Bangumi、AniList、Fandom / 灰机（失败自动跳过）
- 萌娘检索改用 opensearch（修复 list=search 401）

### Fixed
- 流式只展示 narrative 并反转义，消除 JSON 与字面换行转义刷屏、结束跳变
- 自定义世界 Key 走引擎仓；丹药等赠品识别与兜底落库
- 游戏事件输出改为单一 JSON 对象 + response_format 强制，杜绝漏数据块
- 生成按钮与婚姻提示去掉 UI 历史说明，只留操作指引

## [0.0.5] - 2026-09-27

### Added
- Responses API previous_response_id 服务端对话链，断链自动回退全量历史
- 界面 UI 多语言：简体中文 / 繁體中文 / English / 日本語
- 欢迎页语言切换；各世界观 startBtn 多语言；开局弹窗设角色名与初始年龄
- 婚姻侧栏（按世界观用词）；常驻自由行动输入框
- 自定义世界支持游戏/动画/漫画/影视，维基为独立可选信源
- 生成失败自动重连（最多 3 次）；Android 真流式 SSE 输出

### Fixed
- API Key 双缓存打通，resolveKey 回退全局密钥仓
- 事件并发闸误用 loading 导致 AI 一直「叙事中」
- 流式回调注册顺序竞态、8s 快退误伤进行中输出
- 欢迎页与游戏界面重叠；新地图自动落位；同据点路程 1 天
- BGM 后台暂停、回前台防叠音；对话上下文完整回放

## [0.0.3] - 2026-09-27

### Added
- 完整界面 UI 多语言：简体中文 / 繁體中文 / English / 日本語
- 欢迎页「🌐 语言」入口，新开局继承全局语言偏好
- 双语 README、LICENSE（MIT）、CHANGELOG

### Security
- API Key 安卓端改为 Android Keystore AES-256-GCM 加密；堵死明文 localStorage 回退
- HTTP 桥 SSRF 防护、跨 origin 重定向剥离认证头、toast XSS 转义
- 三审批修：Key 空写覆盖、recover 竞态、progress 白名单、流式串扰

## [0.0.2.1] - 2026-09-26

### Fixed
- 婚姻性别规则与场景 NPC 性别显示
- NPC 点名档案
- 独立审查问题批修（Key / API 保存 / MIDI / 弹窗 / 恩怨 / 任务 / 流式）

## [0.0.2] - 2026-09-26

### Added
- 恩怨手动增删；负好感自动写入恩怨 / 仇人
- NPC 关系网双向同步与界面展示
- 流式输出、changes 熔断与存档导出导入
- 书籍人物考据并种子为游戏 NPC
- 自定义世界：JSON 导入 / 从书 AI 生成 / 联网补充设定
- 世界观切换改为独立存档槽

### Fixed
- XSS 与 Electron 安全面加固
- 联网补充改为国内信源优先

## [0.0.1] - 2026-09-26

### Added
- 初版：六世界观、自定义模型接入、事件循环与 JSON changes 落库
- 委托任务、背景音乐（mp3 / MIDI）、人物记忆
- Windows 便携包与 Android APK 发布

[Unreleased]: https://github.com/Fly143/LvJie-WanJie/compare/v0.5.6...HEAD
[0.5.6]: https://github.com/Fly143/LvJie-WanJie/compare/v0.5.5...v0.5.6
[0.5.5]: https://github.com/Fly143/LvJie-WanJie/compare/v0.5.4...v0.5.5
[0.5.4]: https://github.com/Fly143/LvJie-WanJie/compare/v0.5.3...v0.5.4
[0.5.3]: https://github.com/Fly143/LvJie-WanJie/compare/v0.5.2...v0.5.3
[0.5.2]: https://github.com/Fly143/LvJie-WanJie/compare/v0.5.1...v0.5.2
[0.5.1]: https://github.com/Fly143/LvJie-WanJie/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/Fly143/LvJie-WanJie/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/Fly143/LvJie-WanJie/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/Fly143/LvJie-WanJie/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/Fly143/LvJie-WanJie/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/Fly143/LvJie-WanJie/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Fly143/LvJie-WanJie/compare/v0.0.7.1...v0.1.0
[0.0.7.1]: https://github.com/Fly143/LvJie-WanJie/compare/v0.0.7...v0.0.7.1
[0.0.7]: https://github.com/Fly143/LvJie-WanJie/compare/v0.0.6...v0.0.7
[0.0.6]: https://github.com/Fly143/LvJie-WanJie/compare/v0.0.5...v0.0.6
[0.0.5]: https://github.com/Fly143/LvJie-WanJie/compare/v0.0.3...v0.0.5
[0.0.3]: https://github.com/Fly143/LvJie-WanJie/compare/v0.0.2.1...v0.0.3
[0.0.2.1]: https://github.com/Fly143/LvJie-WanJie/releases/tag/v0.0.2.1
[0.0.2]: https://github.com/Fly143/LvJie-WanJie/releases/tag/v0.0.2
[0.0.1]: https://github.com/Fly143/LvJie-WanJie/releases/tag/v0.0.1
