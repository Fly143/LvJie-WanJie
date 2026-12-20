# 构建指南

本文档面向**需要自行打包**的人（分发者、CI、想装最新版但没等 Release 的玩家）。
只想玩的话，直接去 [Releases](https://github.com/Fly143/LvJie-WanJie/releases) 下载即可。

| 目标 | 命令 | 产物 |
| --- | --- | --- |
| Windows 便携包 | `npm start` 后打包 `runtime/` | `runtime/` 整目录 |
| Android APK | `cd android && gradlew.bat assembleRelease` | `android/app/build/outputs/apk/release/app-release.apk` |

---

## 环境要求

### 通用

- **Node.js**（仅用于同步资源与跑脚本；游戏本体是原生 ESM，无 bundler、无运行时依赖）

### Windows 桌面版

- **Electron 发行版**，放在仓库根的 `runtime/` 目录（不入库，需自行准备）
  - 获取方式见下文「准备 runtime」

### Android APK

| 项 | 要求 |
| --- | --- |
| JDK | **17 或更高**（`compileOptions` / `jvmTarget` 均为 17；实测 JDK 21 可用） |
| Android SDK | **35**（`compileSdk = 35`、`targetSdk = 35`；`minSdk = 24`） |
| Build Tools | 34.0.0 或更高 |
| Gradle | 8.9（wrapper 自动下载，无需单独安装） |

SDK 路径写在 `android/local.properties`：

```properties
sdk.dir=C\:\\Android\\Sdk
```

> Windows 路径里的反斜杠要写成双反斜杠。该文件不入库，每台机器各自配置。

---

## Windows 桌面版

### 准备 runtime

`runtime/` 是官方 Electron 发行版 + 本项目资源，**不纳入版本管理**。

```bash
# 方式一：自动重建（需要能访问 GitHub 下载 Electron）
npm run rebuild:runtime

# 方式二：手动放置
# 1. 下载官方 Electron 43 的 win-x64 zip
# 2. 解压到仓库根目录的 runtime/
# 3. 用 AW_ELECTRON_ZIP 指定本地 zip 也可以：
AW_ELECTRON_ZIP=D:/electron-v43.5.1-win32-x64.zip npm run rebuild:runtime
```

重建后 `runtime/` 里应该有：

```
runtime/
├─ AgentWorlds.exe          # 启动器壳（几 KB）
├─ AgentWorlds-core.exe     # 真正的 Electron 主程序（200+ MB）
├─ resources/app/           # 游戏本体（由 sync-runtime.js 同步）
├─ ffmpeg.dll / *.pak / icudtl.dat ...
└─ version                  # Electron 版本号
```

> `AgentWorlds.exe` 是启动器壳：先按原样启动，若几秒内退出（部分受限/远程会话里 Chromium 沙箱初始化失败，进程会在加载游戏代码前静默退出）就自动带 `--no-sandbox` 重试一次。
> `AgentWorlds-core.exe` 不要直接双击——它需要 `--no-sandbox` 才能起，这正是壳要解决的问题。

### 开发启动

```bash
npm install      # 安装 electron（仅 devDependency）
npm start        # 同步 app/ → runtime/resources/app/ 并拉起 AgentWorlds.exe
```

`npm start` 会自动清掉 `ELECTRON_RUN_AS_NODE`（否则 exe 会被当成 node 跑，静默秒退），并在秒退时回退 `--no-sandbox`。

也可以直接双击仓库根目录的 **`启动游戏.cmd`**（等价于 `npm start`）。

开发中只更新资源、不重启：

```bash
npm run sync     # 仅同步 app/ → runtime/resources/app/
```

### 打包便携包

把整个 `runtime/` 目录压成 zip 即可：

```bash
# 先确保资源是最新的
npm run sync

# 打包（Windows 自带压缩，或任意压缩工具）
# 产物：LvJie-<版本>-win-x64.zip
```

> ⚠️ 必须**完整解压**后再运行。直接在压缩包预览里双击 exe，只会解出一个 exe，`resources/` 不在旁边，必然打不开。

---

## Android APK

### 构建命令

```bash
cd android

# 发布包（对外分发；使用 debug 签名配置，未开启混淆，可直接安装）
gradlew.bat assembleRelease
# 产物：app/build/outputs/apk/release/app-release.apk

# 调试包
gradlew.bat assembleDebug
# 产物：app/build/outputs/apk/debug/app-debug.apk
```

### 资源同步机制

`android/app/src/main/assets/www/` 是**构建产物，不纳入版本管理**（见根 `.gitignore`）。

它由 `scripts/sync-android.js` 从仓库根的 `app/` 与 `assets/` 生成，并已挂到 Gradle：

```kotlin
// android/app/build.gradle.kts
val syncAndroidAssets = tasks.register<Exec>("syncAndroidAssets") {
    workingDir = rootProject.projectDir.parentFile
    onlyIf { System.getenv("SKIP_ASSETS_SYNC") == null }
    commandLine("node", .../scripts/sync-android.js)
}
tasks.matching { it.name == "preBuild" }.configureEach { dependsOn(syncAndroidAssets) }
```

所以 **`assembleRelease` / `assembleDebug` 会自动同步，不需要手动执行**。

构建日志里应该能看到：

```
> Task :app:syncAndroidAssets
android assets sync → .../android/app/src/main/assets/www
  copied 0, removed 0, unchanged 84 (total 84)
> Task :app:preBuild
```

`copied` 大于 0 表示本次构建带上了 `app/` 的新改动。

#### 手动执行

```bash
# 在仓库根目录
node scripts/sync-android.js

# 只检查差异（不写入），有差异时退出码 1 —— 适合 CI
node scripts/sync-android.js --check
```

#### 增量同步

脚本逐文件比对（先比大小，再逐字节），**只写真正变化的文件**。

原因：Gradle 依据文件 mtime/size 判断资源是否变化。若每次构建都重写全部文件，`mergeReleaseAssets` 会认为资源全变了，增量构建彻底失效（每次都要重新打包，构建时间从 3 秒涨到 2 分 45 秒）。

实测行为：

| 场景 | 结果 |
| --- | --- |
| 内容与目标一致（即使 mtime 变了） | `unchanged`，不重写 |
| 内容变化 | `copied`，写入 |
| 源文件被删除 | `removed`，从目标删除 |
| 目标出现源没有的文件 | `removed`，删除 |

#### 跳过自动同步

```bash
SKIP_ASSETS_SYNC=1 gradlew.bat assembleRelease
```

仅在「已提前同步过」或「CI 环境 node 不可用」时使用。跳过时不会报错，但打出的 APK 会包含**上一次同步时的代码**。

### 常见问题

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `node: not found` / `'node' 不是内部或外部命令` | node 不在 PATH | 安装 Node.js 并确认 `node -v` 可用；或设 `SKIP_ASSETS_SYNC=1` 并手动同步 |
| `SDK location not found` | `local.properties` 缺失或 `sdk.dir` 错误 | 创建 `android/local.properties`，写入 `sdk.dir=C\:\\Android\\Sdk` |
| `Unsupported class file major version 65` | JDK 版本不匹配 | 用 JDK 17–21 |
| 构建成功但 APK 里是旧代码 | 曾用过 `SKIP_ASSETS_SYNC=1` | 去掉该变量重新构建，或先手动 `node scripts/sync-android.js` |
| `Task :app:syncAndroidAssets FAILED` | `app/` 不存在或脚本语法错误 | 在仓库根目录执行 `node scripts/sync-android.js` 看具体报错 |

---

## 产物验证

### Android

```bash
# 比对某个文件：APK 内 vs 源码
unzip -p android/app/build/outputs/apk/release/app-release.apk \
  assets/www/js/engine/dao.js | md5sum
md5sum app/js/engine/dao.js

# 列出包内所有模块
unzip -l android/app/build/outputs/apk/release/app-release.apk | grep "assets/www/js/engine/"

# 检查签名（应与旧版一致，才能覆盖安装）
apksigner verify --print-certs app/build/outputs/apk/release/app-release.apk
```

### Windows

```bash
# 确认 runtime 里的资源是最新的
diff -r app runtime/resources/app --exclude=assets
```

---

## 版本号管理

版本号分布在 4 处，发版时需同步：

| 文件 | 字段 |
| --- | --- |
| `package.json` | `version` |
| `android/app/build.gradle.kts` | `versionCode`（整数，每次发版 +1）、`versionName` |
| `README.md` / `README.en.md` | 徽章 `release-vX.Y.Z` |
| `CHANGELOG.md` | `[Unreleased]` 转为正式版本段 |

```bash
# 示例：发到 0.6.0
# 1. 改上述 4 处
# 2. 跑全量测试
npm run smoke:engine && npm run smoke:stage
# 3. 提交、打 tag、推送
git commit -am "release: 0.6.0"
git tag v0.6.0
git push origin master --tags
```

> `versionCode` 必须递增，否则 Android 无法覆盖安装。
