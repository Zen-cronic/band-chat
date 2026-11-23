package com.kaungzinhein.bandchat

import com.google.firebase.Firebase
import com.google.firebase.remoteconfig.remoteConfig
import com.google.firebase.remoteconfig.remoteConfigSettings
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeoutOrNull

// Cloud model names come from Remote Config, the same keys and defaults as src/ai/models.ts.
object Models {
    const val JAM_KEY = "bandchat_jam_cloud_model"
    const val PRODUCER_KEY = "bandchat_producer_model"
    const val DEFAULT = "gemini-3.5-flash-lite"

    // The app never calls a hydrogen model, whatever Remote Config says.
    private val BLOCKED = Regex("hydrogen", RegexOption.IGNORE_CASE)

    @Volatile private var loaded = false

    private suspend fun load() {
        if (loaded) return
        val rc = Firebase.remoteConfig
        rc.setConfigSettingsAsync(remoteConfigSettings { minimumFetchIntervalInSeconds = 3600 }).await()
        rc.setDefaultsAsync(mapOf(JAM_KEY to DEFAULT, PRODUCER_KEY to DEFAULT)).await()
        withTimeoutOrNull(3000) { runCatching { rc.fetchAndActivate().await() } }
        loaded = true
    }

    suspend fun name(key: String): String {
        runCatching { load() }
        val name = runCatching { Firebase.remoteConfig.getString(key) }.getOrNull().orEmpty().ifBlank { DEFAULT }
        return if (BLOCKED.containsMatchIn(name)) DEFAULT else name
    }
}
