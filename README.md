<div align="center">

# 旅界（LvJie）

**AI 驱动的多世界观开放世界文字游戏**

[简体中文](README.md) · [English](README.en.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20Android-blue.svg)](https://github.com/Fly143/LvJie-WanJie/releases)
[![Release](https://img.shields.io/badge/release-v0.6.0-blue)](https://github.com/Fly143/LvJie-WanJie/releases)
[![Electron](https://img.shields.io/badge/Electron-43-47848f.svg)](https://www.electronjs.org/)

选择修仙 / 玄幻 / 武侠 / 职场 / 末世 / 西幻，接入自定义大模型 API，实时生成剧情与数据变化。

</div>

---

## 目录

- [功能特性](#功能特性)
- [游戏截图](#游戏截图)
- [快速开始](#快速开始)
- [API 配置](#api-配置)
- [自定义世界](#自定义世界)
- [世界观一览](#世界观一览)
- [文档](#文档)
- [注意事项](#注意事项)
- [许可](#许可)

---

## 功能特性

**世界与叙事**
- 六套完整世界观包：等级表、货币、场景行动、升级动词、主题皮肤、AI 铁律
- **自定义世界包**：JSON 导入，或按书名/设定用 AI 生成草稿（欢迎页「🛠 自定义世界」）
- 事件循环：行动 / 选项 / 自由输入 → JSON `changes` 自动落库（货币、进度、物品、地图、同伴、任务）
- AI 风格四档可调：开挂 / 慷慨 / 正常 / 艰难（实时改变判定松紧与奖励厚薄）

**长线玩法**
- **人生线**：同伴一生会经历人生大事（报恩 / 寻仇 / 夺宝 / 婚配 / 心魔），最多 8 件
- **往生录**：角色寿元耗尽后生成传记，八种笔法 × 五卷生平，可导出文本或分享图
- **道途与意境**：行为契合某理念会开启道途，长期不循则自行消退
- **器物侵蚀**：装备有认主 / 承载 / 温养 / 反噬四维度，神器有代价
- **跨世界残留**：换世界时上一世未了的因果会跟过来
- **生涯榜**：跨存档的永久成绩记录（最高境界 / 最长寿命 / 最多同伴 / 最多道途）

**同伴系统**
- 邀请同行后随你移动、始终在场；队伍栏显示战力 / 同行天数 / 近况
- 每人每天可「切磋交流」；年龄随游戏天数推进
- 人物记忆：同伴 / 场景 NPC 进存档，点名找人时按需注入档案

**其他**
- 自定义模型接入：Base URL + API Key + 模型，协议支持 **chat** / **response**
- **模型分工**：叙事 / 记述 / 世界生成可用不同 Key（贵的跑叙事，便宜的跑世界生成）
- 可「刷新模型列表」从 `GET {Base URL}/models` 拉取选用
- 背景音乐支持 mp3 与 **MIDI**（Web Audio 合成）
- chat 协议流式输出；changes 单轮数值熔断
- 按世界观独立存档槽，切换世界即读档；设置里可导出 / 导入存档 JSON
- **界面多语言**：简体中文 / 繁體中文 / English / 日本語
- API Key 加密保存（桌面 safeStorage / 安卓 Android Keystore），不入存档
- **玩家修正入口**：AI 生成出错时可手动移出名录、丢弃物品、删除地点、修正境界

## 游戏截图

<p align="center">
  <img src="docs/screenshots/pc-scene.png" width="32%" alt="场景与行动" />
  <img src="docs/screenshots/pc-map.png" width="32%" alt="世界地图" />
  <img src="docs/screenshots/pc-story.png" width="32%" alt="剧情生成" />
</p>

## 快速开始

### Windows

从 [Releases](https://github.com/Fly143/LvJie-WanJie/releases) 下载 `LvJie-*-win-x64.zip`，**先完整解压**，然后双击解压目录里的 **`AgentWorlds.exe`**。

> 包内有两个 exe，属正常结构：
> - `AgentWorlds.exe`（几 KB）= **启动器壳**：先按原样启动，若几秒内退出（部分受限/远程会话里 Chromium 沙箱初始化失败，进程会在加载游戏代码前静默退出）就自动带 `--no-sandbox` 重试一次 —— 因此**任何情况下双击都能启动**
> - `AgentWorlds-core.exe`（200+ MB）= 真正的 Electron 主程序（官方发行版改名）；**不要直接双击它**（它需要 `--no-sandbox` 才能起，这正是壳要解决的问题）
>
> 首次运行可能弹「Windows 已保护你的电脑 / 无法验证发布者」：点「更多信息 → 仍要运行」或「运行」即可（未做代码签名）。

### Android

从 [Releases](https://github.com/Fly143/LvJie-WanJie/releases) 下载 `LvJie-*-android.apk`，安装后打开「旅界」。

> 若与已安装的同包名版本签名不一致，需先卸载旧包再装（卸载会丢应用内存档，建议先在设置里导出）。

### Linux / 开发机（免打包）

```bash
npm install
npx electron .
```

（`electron` 仅开发依赖；游戏本体为原生 ESM，无 bundler。）

## API 配置

> ⚠️ **需要自备 API Key**。本项目不自建代理通道，所有模型调用都由你的 Key 直接访问上游。

设置里选「**自定义**」，填写：

1. **协议**
   - `chat` → `POST {Base URL}/chat/completions`
   - `response` → `POST {Base URL}/responses`
2. **Base URL**、**模型名**、**API Key**
3. 需要时点 **刷新模型列表**（`GET {Base URL}/models`）拉取该端点支持的模型
4. 点 **测试连接** 验证（会显示耗时与模型回话）
5. 点 **保存并选用**

支持保存多条配置并切换；Key 优先经系统安全存储加密落盘，**不会写入存档 JSON**。

### 模型分工

「已保存」面板下方可为三种用途分别指定 Key：

| 角色 | 用途 | 建议 |
| --- | --- | --- |
| 叙事 | 正文生成 | 质量优先 |
| 记述 | 摘要、传记 | 便宜快速 |
| 世界生成 | 地图、地点 | 便宜快速 |

选「跟随当前选中」即与主 Key 一致（默认）。

### 常用服务商一键快填

「自定义」面板顶部有常用服务商预设，点一下会：

1. 自动填好协议 / Base URL / 模型 / 备注名
2. 在下方展开该家的**申请步骤**（打开哪个网址、点哪里、粘到哪里、怎么选模型）
3. 给出申请 Key 的地址（只读输入框，方便复制）

| 类别 | 服务商 | Base URL | 默认模型 | 申请 Key（点进去创建后复制） |
| --- | --- | --- | --- | --- |
| **免费档** | **讯飞星火（Spark）**（免费档 `lite`） | `https://spark-api-open.xf-yun.com/v1` | `lite` | https://console.xfyun.cn/services/cbm |
| | **智谱（GLM）**（免费档 `glm-4.7-flash`，**需账号有余额**） | `https://open.bigmodel.cn/api/paas/v4` | `glm-4.7-flash` | https://open.bigmodel.cn/usercenter/apikeys |
| **其他主流服务商** | 小米（MiMo） | `https://api.xiaomimimo.com/v1` | `mimo-v2.6-flash` | https://platform.xiaomimimo.com/#/console/api-keys |
| | 深度求索（DeepSeek） | `https://api.deepseek.com/v1` | `deepseek-flash` | https://platform.deepseek.com/api_keys |
| | 通义千问（Qwen） | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` | https://bailian.console.aliyun.com/?apiKey=1 |
| | 月之暗面（Kimi） | `https://api.moonshot.cn/v1` | `kimi-k2.6` | https://platform.moonshot.cn/console/api-keys |
| | 豆包（Doubao） | `https://ark.cn-beijing.volces.com/api/v3` | `doubao-2.0-pro` | https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey |
| | 硅基流动（SiliconFlow） | `https://api.siliconflow.cn/v1` | `Qwen/Qwen3-8B` | https://cloud.siliconflow.cn/account/ak |
| | 商汤日日新（SenseNova） | `https://api.sensenova.cn/compatible-mode/v2` | `SenseChat-5` | https://platform.sensenova.cn/ （登录后左侧「API Key 管理」） |
| | 腾讯混元（Hunyuan） | `https://tokenhub.tencentmaas.com/v1` | `hy3` | https://console.cloud.tencent.com/tokenhub/apikey |

> 游戏内**免费档（讯飞星火、智谱 GLM）**写了详细的免费说明：免费的是哪个模型、要不要充值、充多少（例如**智谱的免费 Flash 档要求账号有余额**，余额为 0 会报「余额不足或无可用资源包」，去「财务/充值」用自定义金额充一点点即可，余额只当门槛、用免费模型不扣）。其余服务商只保留标准四步：打开申请页 → 创建并复制 Key → 粘贴到「API Key」→「测试连接」。各家额度以官方公告与定价页为准。

## 自定义世界

欢迎页 **🛠 自定义世界**：

1. **从作品生成**：填书名 + 设定摘要（可选等级表），用已配置的 API 生成世界包草稿
2. **整本小说**：上传 / 粘贴 TXT，自动抽样开头 / 中段 / 结尾章节考据 → 合并设定 → 生成草稿
3. **联网补充**：优先萌娘百科 / 百度百科，可选维基回退；或粘贴设定帖 URL 抓正文
4. **人物 NPC**：从考据选出主要人物，生成 8~12 个带档案的 `map.people` 种子
5. **粘贴 JSON**：按 `worldpack.js` 字段校验后保存
6. 自定义世界出现在欢迎页，拥有独立存档槽；可导出 JSON 分享

## 世界观一览

| 包 | 升级 | 进度 | 场景示例 |
| --- | --- | --- | --- |
| 修仙 | 突破 | 修为 | 游历、除妖、打坐 |
| 玄幻 | 破境 | 灵力 | 闯荡、挑战、吐纳 |
| 武侠 | 精进 | 内力 | 闯江湖、切磋、运功 |
| 职场 | 晋升 | 声望经验 | 谈判、社交、找机会 |
| 末世 | 进化 | 进化点 | 搜刮、狩猎、守夜 |
| 西幻 | 晋阶 | 魔力 / 经验 | 冒险、讨伐、冥想 |

## 文档

| 文档 | 内容 |
| --- | --- |
| [docs/BUILD.md](docs/BUILD.md) | 构建指南：环境要求、Windows / Android 打包、产物验证、版本号管理 |
| [docs/DEVELOPING.md](docs/DEVELOPING.md) | 开发指南：项目结构、核心模块、回合循环、脚本、测试、开发约定 |
| [docs/ROADMAP.md](docs/ROADMAP.md) | 后续开发路线图 |
| [CHANGELOG.md](CHANGELOG.md) | 变更记录 |

## 注意事项

- 游戏进度按世界观分槽存 localStorage，清站点 / 应用数据会丢档
- API Key 单独加密保存；删某一世界档会保留 Key 与其它世界存档
- 剧情由 AI 生成，可能包含虚构或错误内容
- 需要自备 API Key，所有调用直接访问上游服务商

## 许可

[MIT](LICENSE) © Fly143
