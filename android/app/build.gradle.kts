plugins {
    id("com.android.application")
}

// Cargo.toml is the single source of truth for the release version.
val cargoToml = rootProject.file("../Cargo.toml")
val cargoVersion = Regex("""^version\s*=\s*"([^"]+)"$""", RegexOption.MULTILINE)
    .find(cargoToml.readText())
    ?.groupValues
    ?.get(1)
    ?: error("version not found in ${cargoToml}")
val versionParts = cargoVersion.split('.').map { it.toInt() }
val androidVersionCode = versionParts[0] * 10_000 + versionParts[1] * 100 + versionParts[2]

android {
    namespace = "com.rvoidex7.r7crypto"
    compileSdk = 36
    ndkVersion = "28.2.13676358"
    buildToolsVersion = "36.0.0"

    defaultConfig {
        applicationId = namespace
        minSdk = 26
        targetSdk = 36
        versionCode = androidVersionCode
        versionName = cargoVersion
    }

    buildTypes {
        getByName("release") {
            isMinifyEnabled = false
        }
    }

    // Google's dependency blob is encrypted for Google only, so it is noise
    // for F-Droid (and for anyone auditing the APK).
    dependenciesInfo {
        includeInApk = false
        includeInBundle = false
    }

    // The native libraries come from cargo-ndk, not from Gradle/CMake.
    sourceSets {
        getByName("main") {
            jniLibs.srcDirs("src/main/jniLibs")
        }
    }
}

dependencies {
    implementation("androidx.games:games-activity:4.4.2")
    // GameActivity extends AppCompatActivity but does not bring AppCompat's
    // resources transitively. Without this, AAPT cannot resolve the manifest
    // theme. The official AGDK sample uses the same explicit dependency.
    implementation("androidx.appcompat:appcompat:1.6.1")
    // The host activity names WindowInsetsCompat/Insets directly; declare it
    // instead of relying on AppCompat's transitive dependency.
    implementation("androidx.core:core:1.9.0")
}
