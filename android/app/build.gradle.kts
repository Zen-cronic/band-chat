plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.serialization")
    id("com.google.devtools.ksp")
}

// The release keystore lives outside the repository. scripts/build-release.sh sets these from the macOS Keychain.
val releaseStore: String? = System.getenv("BANDCHAT_KEYSTORE")
val releasePass: String? = System.getenv("BANDCHAT_KEYSTORE_PASSWORD")

android {
    namespace = "com.kaungzinhein.bandchat"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.kaungzinhein.bandchat"
        // Firebase AI Logic on-device inference needs API 26 or newer
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    signingConfigs {
        if (releaseStore != null && releasePass != null) {
            create("release") {
                storeFile = file(releaseStore)
                storePassword = releasePass
                keyAlias = "bandchat"
                keyPassword = releasePass
            }
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("release")
        }
    }
    buildFeatures { buildConfig = true }
    testOptions {
        unitTests.all {
            val fixture = rootProject.file("schema/edit-request.json")
            it.inputs.file(fixture)
            it.systemProperty("editFixture", fixture.absolutePath)
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.9.2")
    implementation("androidx.webkit:webkit:1.18.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.13.0")
    implementation("com.google.firebase:firebase-ai:18.2.0")
    implementation("com.google.firebase:firebase-ai-ondevice:16.0.0-beta08")
    implementation("com.google.firebase:firebase-config:24.0.1")
    implementation("com.google.firebase:firebase-appcheck-playintegrity:20.1.0")
    // The debug provider is only in debug builds; release builds use Play Integrity
    debugImplementation("com.google.firebase:firebase-appcheck-debug:20.1.0")
    ksp("com.google.firebase:firebase-ai-ksp-processor:17.0.0")
    testImplementation("junit:junit:4.13.2")
}

// The band's UI is the web app, built for Android into assets/web (see vite.android.config.ts at the repo root).
// The same check as the web and iPhone builds then fails the build, and deletes assets/web, if an App Check debug
// token is in it.
val bundleWeb by tasks.registering(Exec::class) {
    description = "Builds the web UI for the WebView and checks it for an App Check debug token"
    workingDir = rootProject.projectDir.parentFile
    commandLine(
        "sh", "-c",
        "npx vite build --config vite.android.config.ts && node scripts/check-no-debug-token.ts android/app/src/main/assets/web",
    )
    onlyIf { !project.hasProperty("skipWeb") }
}
tasks.named("preBuild") { dependsOn(bundleWeb) }
