plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.google.services)
}

android {
    namespace = "com.nexora.messaging"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.nexora.messaging"
        minSdk = 24
        targetSdk = 36
        versionCode = 1
        versionName = "0.6.0"

        vectorDrawables {
            useSupportLibrary = true
        }
    }

    buildTypes {
        debug {
            val useEmulators = (project.findProperty("nexora.useEmulators") as String?)
                ?.toBooleanStrictOrNull() ?: true
            buildConfigField("Boolean", "USE_FIREBASE_EMULATORS", useEmulators.toString())
        }
        release {
            isMinifyEnabled = false
            buildConfigField("Boolean", "USE_FIREBASE_EMULATORS", "false")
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

    buildFeatures {
        compose = true
        buildConfig = true
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

// When running Gradle under a JRE without jlink (such as IntelliJ JBR),
// point JavaCompile to an installed full JDK if available on the host.
val currentJavaHome = File(System.getProperty("java.home"))
val hasJlinkInCurrentJvm = File(currentJavaHome, "bin/jlink").exists() ||
    File(currentJavaHome, "bin/jlink.exe").exists()
if (!hasJlinkInCurrentJvm) {
    tasks.withType<JavaCompile>().configureEach {
        javaCompiler.set(
            javaToolchains.compilerFor {
                languageVersion.set(JavaLanguageVersion.of(24))
            }
        )
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.activity.compose)

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.ui)
    implementation(libs.androidx.ui.graphics)
    implementation(libs.androidx.ui.tooling.preview)
    implementation(libs.androidx.material3)
    implementation(libs.androidx.material.icons.extended)
    implementation(libs.androidx.navigation.compose)
    implementation(libs.kotlinx.coroutines.play.services)
    implementation(libs.coil.compose)

    // Firebase SDKs wired to android/app/google-services.json (nexora-messaging-app)
    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.auth)
    implementation(libs.firebase.firestore)
    implementation(libs.firebase.database)
    implementation(libs.firebase.messaging)
    implementation(libs.firebase.storage)
    implementation(libs.firebase.appcheck.playintegrity)
    debugImplementation(libs.firebase.appcheck.debug)

    debugImplementation(libs.androidx.ui.tooling)
}
