plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val ciVersionCode = (project.findProperty("versionCode") as? String)?.toIntOrNull() ?: 1
val ciVersionName = (project.findProperty("versionName") as? String)
    ?.takeIf { it.isNotBlank() }
    ?: "1.0.$ciVersionCode"

val keystoreFile = file(
    System.getenv("SIGNING_KEYSTORE_PATH")?.takeIf { it.isNotBlank() } ?: "release-keystore.jks"
)
val keystoreStorePassword = System.getenv("SIGNING_STORE_PASSWORD").orEmpty()
val keystoreKeyAlias = System.getenv("SIGNING_KEY_ALIAS").orEmpty()
val keystoreKeyPassword = System.getenv("SIGNING_KEY_PASSWORD").orEmpty()
val hasFixedSigning = keystoreFile.exists() &&
    keystoreStorePassword.isNotBlank() &&
    keystoreKeyAlias.isNotBlank() &&
    keystoreKeyPassword.isNotBlank()

android {
    namespace = "com.jihocare.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.jihocare.app"
        minSdk = 26
        targetSdk = 35
        versionCode = ciVersionCode
        versionName = ciVersionName

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    buildFeatures {
        buildConfig = true
    }

    signingConfigs {
        if (hasFixedSigning) {
            create("fixed") {
                storeFile = keystoreFile
                storePassword = keystoreStorePassword
                keyAlias = keystoreKeyAlias
                keyPassword = keystoreKeyPassword
            }
        }
    }

    buildTypes {
        debug {
            if (hasFixedSigning) {
                signingConfig = signingConfigs.getByName("fixed")
            }
        }
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            signingConfig = if (hasFixedSigning) {
                signingConfigs.getByName("fixed")
            } else {
                signingConfigs.getByName("debug")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.work:work-runtime-ktx:2.10.0")

    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.9.0")

    implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
    implementation("com.google.firebase:firebase-firestore")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}

val syncWebAssets by tasks.registering(Sync::class) {
    val repoRoot = rootProject.projectDir.parentFile
    from(repoRoot) {
        include("index.html", "voice-headless.html", "css/**", "js/**")
    }
    into(file("src/main/assets/web"))
}

tasks.named("preBuild").configure {
    dependsOn(syncWebAssets)
}
