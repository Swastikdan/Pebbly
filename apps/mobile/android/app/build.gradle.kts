plugins {
  id("com.android.application")
  id("org.jetbrains.kotlin.android")
  id("com.margelo.nitroui")
}

val testSigning = System.getenv("FLUX_ANDROID_TEST_SIGNING") == "1"
val releaseSigning = listOf(
  "FLUX_ANDROID_KEYSTORE",
  "FLUX_ANDROID_STORE_PASSWORD",
  "FLUX_ANDROID_KEY_ALIAS",
  "FLUX_ANDROID_KEY_PASSWORD",
).associateWith { System.getenv(it)?.takeIf(String::isNotBlank) }

android {
  namespace = "com.example.fluxnitro"
  compileSdk = 36
  ndkVersion = "29.0.14206865"
  defaultConfig {
    applicationId = "app.flux.local"
    minSdk = 26
    targetSdk = 36
    versionCode = System.getenv("FLUX_NITRO_VERSION_CODE")?.toIntOrNull() ?: 1
    versionName = System.getenv("FLUX_NITRO_VERSION") ?: "1.0"
  }
  signingConfigs {
    if (releaseSigning.values.all { it != null }) {
      create("production") {
        storeFile = file(releaseSigning.getValue("FLUX_ANDROID_KEYSTORE")!!)
        storePassword = releaseSigning.getValue("FLUX_ANDROID_STORE_PASSWORD")
        keyAlias = releaseSigning.getValue("FLUX_ANDROID_KEY_ALIAS")
        keyPassword = releaseSigning.getValue("FLUX_ANDROID_KEY_PASSWORD")
      }
    }
  }
  buildTypes {
    getByName("debug") {
      applicationIdSuffix = ".dev"
      signingConfig = signingConfigs.getByName("debug")
    }
    getByName("release") {
      isMinifyEnabled = true
      isShrinkResources = true
      proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
      if (testSigning) applicationIdSuffix = ".pebbly"
      signingConfig = if (testSigning) signingConfigs.getByName("debug")
        else signingConfigs.findByName("production")
    }
  }
}

dependencies {
  val runtime = project(":runtime")
  implementation(runtime)
}
