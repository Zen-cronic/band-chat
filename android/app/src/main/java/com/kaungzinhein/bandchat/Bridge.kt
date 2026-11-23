package com.kaungzinhein.bandchat

import android.content.Intent
import android.net.Uri
import android.util.Base64
import android.util.Log
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.core.content.FileProvider
import androidx.lifecycle.lifecycleScope
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import com.google.firebase.ai.type.QuotaExceededException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.io.File

// The web UI talks to Kotlin through one message channel, `bandAndroid`, open only to the app's own origin.
// Requests: {id, op, ...}. Replies: {id, ok: true, ...} or {id, ok: false, error: {name, message, status}}.
// The web side is src/android/bridge.ts.
class Bridge(private val activity: ComponentActivity) {
    companion object {
        const val NAME = "bandAndroid"
        const val ORIGIN = "https://appassets.androidplatform.net"
        private const val TAG = "BandChat"
    }

    fun attach(webView: WebView) {
        WebViewCompat.addWebMessageListener(webView, NAME, setOf(ORIGIN)) { _, message: WebMessageCompat, origin: Uri, isMainFrame, reply: JavaScriptReplyProxy ->
            if (!isMainFrame || origin.toString().trimEnd('/') != ORIGIN) return@addWebMessageListener
            val req = runCatching { Json.parseToJsonElement(message.data ?: "").jsonObject }.getOrNull() ?: return@addWebMessageListener
            activity.lifecycleScope.launch { reply.postMessage(handle(req).toString()) }
        }
    }

    private suspend fun handle(req: JsonObject): JsonObject {
        val id = req["id"]?.jsonPrimitive?.int ?: 0
        val op = req["op"]?.jsonPrimitive?.content
        val started = System.currentTimeMillis()
        return try {
            when (op) {
                "status" -> buildJsonObject { put("id", id); put("ok", true); put("status", BandAi.status()); put("appCheck", AppCheckSetup.PROVIDER) }
                "edit", "produce" -> {
                    val prompt = req["prompt"]!!.jsonPrimitive.content
                    val r = if (op == "edit") BandAi.edit(prompt, req["mode"]?.jsonPrimitive?.content ?: "prefer_on_device")
                    else BandAi.produce(prompt, req["schema"]!!.jsonPrimitive.content)
                    val ms = System.currentTimeMillis() - started
                    Log.i(TAG, "$op source=${r.source} model=${r.model} ms=$ms")
                    buildJsonObject { put("id", id); put("ok", true); put("raw", r.raw); put("source", r.source); put("model", r.model); put("ms", ms) }
                }
                "share" -> {
                    share(req["name"]!!.jsonPrimitive.content, req["base64"]!!.jsonPrimitive.content, req["mime"]?.jsonPrimitive?.content ?: "audio/midi")
                    buildJsonObject { put("id", id); put("ok", true) }
                }
                else -> error("unknown op $op")
            }
        } catch (c: CancellationException) {
            // The activity is going away: let the coroutine end instead of replying to a page that's gone.
            throw c
        } catch (t: Throwable) {
            Log.w(TAG, "$op failed after ${System.currentTimeMillis() - started} ms: ${t.javaClass.simpleName}: ${t.message}")
            val status = when {
                t is QuotaExceededException -> 429
                t.message?.contains("429") == true -> 429
                t.message?.contains("403") == true -> 403
                t.message?.contains("401") == true -> 401
                else -> 0
            }
            buildJsonObject {
                put("id", id); put("ok", false)
                put("error", buildJsonObject { put("name", t.javaClass.simpleName); put("message", t.message ?: t.javaClass.simpleName); put("status", status) })
            }
        }
    }

    // A MIDI file from the web UI goes to the Android share sheet.
    private fun share(name: String, base64: String, mime: String) {
        val safe = name.replace(Regex("[^\\w. -]"), "_").ifBlank { "band-chat.mid" }
        val dir = File(activity.cacheDir, "shared").apply { mkdirs() }
        val file = File(dir, safe).apply { writeBytes(Base64.decode(base64, Base64.DEFAULT)) }
        val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.files", file)
        val send = Intent(Intent.ACTION_SEND).apply {
            type = mime
            putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        activity.startActivity(Intent.createChooser(send, safe))
    }
}
