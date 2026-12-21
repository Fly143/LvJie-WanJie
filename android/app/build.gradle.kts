plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.lvjie.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.lvjie.app"
        minSdk = 24
        targetSdk = 35
        versionCode = 21
        versionName = "0.6.0"
    }

    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("debug")
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

// ── 构建前自动同步游戏资源 ────────────────────────────────────────────
// android/app/src/main/assets/www/ 不纳入版本管理，由 scripts/sync-android.js 生成。
// 挂到 preBuild 上，assembleDebug / assembleRelease 都会自动执行，
// 避免「改了 app/ 却打出旧包」这类问题。
//
// 同步是增量的（只写内容变化的文件，mtime 不变），不会破坏 Gradle 增量构建。
// 需要跳过时：SKIP_ASSETS_SYNC=1 ./gradlew assembleRelease
val syncAndroidAssets = tasks.register<Exec>("syncAndroidAssets") {
    group = "build"
    description = "Sync app/ and assets/ into android assets/www (generated, not versioned)"
    workingDir = rootProject.projectDir.parentFile
    onlyIf { System.getenv("SKIP_ASSETS_SYNC") == null }
    commandLine("node", rootProject.projectDir.parentFile.resolve("scripts/sync-android.js").absolutePath)
}

tasks.matching { it.name == "preBuild" }.configureEach {
    dependsOn(syncAndroidAssets)
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.11.0")
}
