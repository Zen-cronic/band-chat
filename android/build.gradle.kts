plugins {
    id("com.android.application") version "9.5.1" apply false
    // Pins the Kotlin compiler that AGP's built-in Kotlin uses (ML Kit's Prompt API ships 2.4 metadata)
    id("org.jetbrains.kotlin.android") version "2.4.21" apply false
    id("org.jetbrains.kotlin.plugin.serialization") version "2.4.21" apply false
    id("com.google.devtools.ksp") version "2.3.14" apply false
}
