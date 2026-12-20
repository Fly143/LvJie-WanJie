# 旅界 Android（WebView 壳，复用桌面端 `app/` 引擎）

本目录是 **WebView 壳**：不包含任何游戏逻辑，加载与 Windows 桌面端同一套 `app/` 引擎（ESM）。
壳层由 `app/src/main/java/com/lvjie/app/MainActivity.kt` 实现，核心是两件事：

1. 内嵌一个 **本地静态服务器**（`ServerSocket`，`127.0.0.1`），从 APK assets 里出 `www/` 静态资源；
2. 向页面注入 **`window.awHost` 桥**，LLM 请求与 API Key 存取都走该桥（与桌面 Electron 端口径一致）。

当前版本：见 `app/build.gradle.kts` 的 `versionCode` / `versionName`（与根 `package.json` 的 `version` 保持一致）。

## 环境要求

- **JDK 17 或更高**（`compileOptions` source/target 与 Kotlin `jvmTarget` 均为 17；实测 JDK 21 可正常构建）
- **Android SDK 35**（`compileSdk = 35`、`targetSdk = 35`；`minSdk = 24`），SDK 路径写在 `local.properties` 的 `sdk.dir`
- Node.js（`sync-android.js` 需要；Gradle 构建时会自动调用）
- Gradle：使用目录内 `gradlew` / `gradlew.bat` 即可（wrapper 会自动下载 Gradle 8.9）

## 目录结构

```
android/
├─ app/src/main/java/com/lvjie/app/MainActivity.kt   # 壳：本地静态服 + awHost 桥 + 密钥加密存储
├─ app/src/main/assets/www/                          # 同步产物（不入库，构建时由 sync-android.js 生成）
├─ app/src/main/res/xml/network_security_config.xml  # 明文流量仅放行 localhost / 127.0.0.1
└─ app/src/main/AndroidManifest.xml                  # INTERNET 权限、networkSecurityConfig
```

## 构建步骤

```bash
cd android

# 发布包（对外分发；使用 debug 签名配置，未开启混淆，可直接安装）
gradlew.bat assembleRelease
# 产物：app/build/outputs/apk/release/app-release.apk

# 调试包（日常开发调试）
gradlew.bat assembleDebug
# 产物：app/build/outputs/apk/debug/app-debug.apk
```

**不需要先手动同步资源**——`assembleRelease` / `assembleDebug` 会通过 `preBuild` 自动调用 `scripts/sync-android.js`。

构建日志里应该能看到：

```
> Task :app:syncAndroidAssets
android assets sync → .../android/app/src/main/assets/www
  copied 0, removed 0, unchanged 84 (total 84)
> Task :app:preBuild
```

如果 `copied` 大于 0，说明本次构建带上了 `app/` 的新改动。

### 跳过自动同步

```bash
SKIP_ASSETS_SYNC=1 gradlew.bat assembleRelease
```

仅在「已提前同步过」或「CI 环境 node 不可用」时使用。跳过时不会报错，但打出的 APK 会包含**上一次同步时的代码**。

### 常见构建问题

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `node: not found` / `'node' 不是内部或外部命令` | node 不在 PATH | 安装 Node.js 并确认 `node -v` 可用；或设 `SKIP_ASSETS_SYNC=1` 并手动同步 |
| `SDK location not found` | `local.properties` 缺失或 `sdk.dir` 错误 | 创建 `android/local.properties`，写入 `sdk.dir=C\:\\Android\\Sdk`（注意双反斜杠） |
| `Unsupported class file major version 65` | JDK 版本过高或过低 | 用 JDK 17–21 |
| 构建成功但 APK 里是旧代码 | 曾用过 `SKIP_ASSETS_SYNC=1` | 去掉该变量重新构建，或先手动 `node scripts/sync-android.js` |
| `Task :app:syncAndroidAssets FAILED` | `app/` 目录不存在或脚本语法错误 | 在仓库根目录执行 `node scripts/sync-android.js` 看具体报错 |

## 与桌面版的差异

### 本地静态服务器（替代 WebViewAssetLoader / file://）

实现**不是** `WebViewAssetLoader`（`https://appassets.androidplatform.net/...` 是旧文档的说法，已废弃）：

- `startLocalServer()` 启动一个 `ServerSocket` 绑定 `127.0.0.1`：优先端口 **8765**，被占用时回退到系统分配的随机端口；
- WebView 加载 `http://127.0.0.1:$port/index.html`；
- 静态文件从 APK assets 的 `www/` 目录读出（路径经 URL 解码以支持中文文件名，拒绝 `..` 路径穿越，按扩展名给出 MIME，含 `.mid`/`.mp3`）；
- 服务器仅在进程存活期间监听，`onDestroy()` 时关闭。

### `awHost` 桥（LLM 不直连网络）

页面注入完整 `window.awHost`，与桌面 Electron 端同一套 API；LLM 调用走该桥而不是页面 `fetch`：

- **`awHost.http`**
  - `request({url, method, headers, body, timeoutMs})` → Promise（非流式，底层 `AndroidHttp.httpRequest`）
  - `stream({url, method, headers, body, timeoutMs})` → `{ok, id}`（流式，底层 `AndroidHttp.httpStream`，SSE 文本按 chunk 透传，解析在 JS 层）
  - `abort(id)` → 取消进行中的流
  - `onChunk(fn)` / `onEnd(fn)`（及 head 回调）→ 注册流式事件订阅，返回退订函数
- **`awHost.secrets`**：`save(payload)` / `load()` / `clear()`（底层 `AndroidHttp.secretsSave/secretsLoad/secretsClear`）——API Key 加密存取，见下「安全说明」。

桥**只注入到本机静态服页面**（`isTrustedPage`：`http://127.0.0.1` 或 `http://localhost`），其他页面拿不到 `awHost`。非本机地址一律不加载（`shouldOverrideUrlLoading` 只放行 `127.0.0.1`）。

### 其他差异

- **存档**：localStorage（WebView `domStorageEnabled`，持久化在应用私有数据中）；**API Key 不进 localStorage**，走 `awHost.secrets` 加密存储。
- **文件选择**：`WebChromeClient.onShowFileChooser` 支持导入/导出文件。
- **MIDI**：无系统 MIDI 代理时 MIDI 可能降级；可用 mp3 / 自定义本地音频。
- WebView 设置：`allowFileAccess=false`、`allowContentAccess=false`、`mixedContentMode=MIXED_CONTENT_NEVER_ALLOW`、`LOAD_NO_CACHE`、`mediaPlaybackRequiresUserGesture=false`；竖屏、软键盘 `adjustResize`。

## 资源同步（重要）

`app/src/main/assets/www/` 是 **`scripts/sync-android.js` 的同步产物，不纳入版本管理**（见 `.gitignore`）。

### 为什么移出版本管理

游戏逻辑只有一份源码：仓库根的 `app/`。`assets/www/` 只是它在 Android 侧的副本。

此前该目录被纳入版本管理，导致两个问题：

1. **容易漏同步**——改了 `app/` 却没同步，仓库里的副本与源码分叉，别人 clone 后构建出的 APK 是旧代码
2. **仓库体积翻倍**——同一份代码存两份，每次改动都要提交两遍

现在改为「源码入库、产物生成」，与 `runtime/`（Electron 发行版）的处理方式一致。

### 自动同步（默认）

Gradle 的 `preBuild` 依赖 `syncAndroidAssets` 任务，`assembleDebug` / `assembleRelease` 都会自动执行：

```kotlin
// android/app/build.gradle.kts
val syncAndroidAssets = tasks.register<Exec>("syncAndroidAssets") {
    workingDir = rootProject.projectDir.parentFile
    onlyIf { System.getenv("SKIP_ASSETS_SYNC") == null }
    commandLine("node", .../scripts/sync-android.js)
}
tasks.matching { it.name == "preBuild" }.configureEach { dependsOn(syncAndroidAssets) }
```

### 手动执行

```bash
# 在仓库根目录执行
node scripts/sync-android.js

# 只检查是否有差异（不写入），有差异时退出码 1 —— 适合 CI 校验
node scripts/sync-android.js --check
```

输出示例：

```
android assets sync → D:\...\android\app\src\main\assets\www
  copied 3, removed 1, unchanged 81 (total 84)
  + js/engine/dao.js
  + js/engine/artifact.js
  - js/engine/zen.js
```

### 增量同步原理

脚本**不是**「整目录删除重拷」，而是逐文件比对（先比大小，再逐字节），只写真正变化的文件。

原因：Gradle 依据文件 mtime/size 判断资源是否变化。若每次构建都重写全部文件，`mergeReleaseAssets` 会认为资源全变了，**增量构建彻底失效**（每次都要重新打包，构建时间从几秒涨到两三分钟）。

实测行为：

| 场景 | 结果 |
| --- | --- |
| 文件内容与目标一致（即使 mtime 变了） | `unchanged`，不重写 |
| 文件内容变化 | `copied`，写入 |
| 源文件被删除 | `removed`，从目标删除 |
| 目标出现源没有的文件 | `removed`，删除 |

### 不要直接编辑 assets/www

该目录下的任何改动都会在下次同步时被覆盖。要改游戏逻辑，改仓库根的 `app/`。

### 验证产物是否包含最新代码

构建后可以直接读 APK 内的文件比对：

```bash
# 比对某个文件
unzip -p android/app/build/outputs/apk/release/app-release.apk \
  assets/www/js/engine/dao.js | md5sum
md5sum app/js/engine/dao.js

# 列出包内所有新增模块
unzip -l android/app/build/outputs/apk/release/app-release.apk | grep "assets/www/js/engine/"
```

## 安全说明

- **HTTP 桥 SSRF 防护**（`isAllowedApiUrl`）：
  - 仅允许 `http`/`https`；拒绝空 host 及 `0.0.0.0`、`169.254.169.254`、`metadata.google.internal` 等元数据/链路本地地址；
  - 本机地址（`localhost`/`127.0.0.1`/`::1`）允许 `http`，**对外只允许 `https`**；
  - 允许的方法仅 `GET/POST/PUT/PATCH/DELETE/HEAD`；超时限制在 1s–180s（`coerceIn(1000, 180000)`）。
- **重定向逐跳校验**：关闭 `instanceFollowRedirects`，手动跟随最多 5 跳，**每一跳**都重新做地址白名单校验，防 30x 绕过；303/301/302 触发降级为 `GET` 并丢弃 body。
- **跨 origin 剥认证头**：`httpRequest` 重定向跨 origin（host+protocol 变化）时丢弃 `Authorization` / `Cookie` / `Proxy-Authorization`，防 Bearer Key 外带（注意：`httpStream` 的重定向目前仅做地址白名单校验，未剥认证头）。
- **明文流量约束**：`AndroidManifest.xml` 虽写 `usesCleartextTraffic="true"`，但实际由 `network_security_config.xml` 约束——`base-config` 禁止明文，**仅** `localhost` / `127.0.0.1` 放行明文（即本机静态服），对外 API 一律 https；WebView 侧还叠加了 `MIXED_CONTENT_NEVER_ALLOW`。
- **API Key 加密存储**：`Android Keystore` 生成 AES-256 密钥（alias `lvjie_apikeys_v1`），`AES/GCM/NoPadding`（128-bit tag）加密后以 `iv:密文` 存入应用私有 SharedPreferences（`lvjie_secrets`）；密钥明文**绝不落 localStorage**（保存时顺带清除可能的历史明文键 `agentworlds_apikeys_v1`），应用 `allowBackup="false"`。
- **桥注入面**：`awHost` 仅注入 `127.0.0.1`/`localhost` 的本机页面；WebView 禁用文件/内容访问。
