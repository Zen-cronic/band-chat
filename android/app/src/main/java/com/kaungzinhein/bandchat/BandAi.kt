@file:OptIn(PublicPreviewAPI::class)

package com.kaungzinhein.bandchat

import com.google.firebase.Firebase
import android.util.Log
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.InferenceMode
import com.google.firebase.ai.InferenceSource
import com.google.firebase.ai.OnDeviceConfig
import com.google.firebase.ai.OnDeviceModelStatus
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.PublicPreviewAPI
import com.google.firebase.ai.type.generationConfig
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject

// Every model call the app makes, through the Firebase AI Logic Android SDK.
// The prompts are written by the web code (src/ai/intent-prompt.ts, src/ai/prompts.ts) and passed in as text,
// so the Android app asks exactly what the web app asks.
object BandAi {
    data class Reply(val raw: String, val source: String, val model: String)

    private val json = Json { encodeDefaults = true }

    private val background = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val editModels = mutableMapOf<String, GenerativeModel>()
    @Volatile private var downloadStarted = false

    // The edit model for a mode. The default on-device model option only: the Pixel 8a's AICore Developer
    // Preview model (OnDeviceModelOption.PREVIEW) is never asked for.
    private suspend fun editModel(mode: String): Pair<GenerativeModel, String> {
        val cloud = Models.name(Models.JAM_KEY)
        val model = synchronized(editModels) {
            editModels.getOrPut("$mode:$cloud") {
                Firebase.ai(backend = GenerativeBackend.googleAI()).generativeModel(
                    modelName = cloud,
                    generationConfig = generationConfig { temperature = 0f },
                    onDeviceConfig = OnDeviceConfig(mode = inferenceMode(mode)),
                )
            }
        }
        return model to cloud
    }

    // Whether this phone's on-device model can answer. On a phone that offers Gemini Nano but hasn't
    // downloaded it, the download starts once in the background (the SDK never starts it by itself).
    suspend fun status(): String {
        val ext = editModel("prefer_on_device").first.onDeviceExtension ?: return "unavailable"
        return when (ext.checkStatus()) {
            OnDeviceModelStatus.AVAILABLE -> "available"
            OnDeviceModelStatus.DOWNLOADING -> "downloading"
            OnDeviceModelStatus.DOWNLOADABLE -> {
                if (!downloadStarted) {
                    downloadStarted = true
                    background.launch { runCatching { ext.download().collect { Log.i("BandChat", "on-device download: $it") } } }
                }
                "downloadable"
            }
            else -> "unavailable"
        }
    }

    private fun inferenceMode(mode: String) = when (mode) {
        "only_on_device" -> InferenceMode.ONLY_ON_DEVICE
        "only_in_cloud" -> InferenceMode.ONLY_IN_CLOUD
        else -> InferenceMode.PREFER_ON_DEVICE
    }

    // A band message: the @Generable EditRequest schema constrains the answer on the phone and in the cloud.
    suspend fun edit(prompt: String, mode: String): Reply {
        val (model, cloud) = editModel(mode)
        val result = model.generateObject(EditRequest.firebaseAISchema(), prompt)
        val onDevice = result.response.inferenceSource == InferenceSource.ON_DEVICE
        val raw = result.response.text?.takeIf { it.isNotBlank() }
            ?: json.encodeToString(EditRequest.serializer(), result.getObject()!!)
        return Reply(raw, if (onDevice) "on_device" else "in_cloud", if (onDevice) "Gemini Nano on this phone" else cloud)
    }

    // The Producer: cloud only, with the web code's arrangement schema.
    suspend fun produce(prompt: String, schema: String): Reply {
        val name = Models.name(Models.PRODUCER_KEY)
        val model = Firebase.ai(backend = GenerativeBackend.googleAI()).generativeModel(
            modelName = name,
            generationConfig = generationConfig {
                temperature = 0.9f
                responseMimeType = "application/json"
                responseJsonSchema = SchemaJson.from(Json.parseToJsonElement(schema).jsonObject)
            },
        )
        val result = model.generateContent(prompt)
        return Reply(result.text.orEmpty(), "in_cloud", name)
    }
}
