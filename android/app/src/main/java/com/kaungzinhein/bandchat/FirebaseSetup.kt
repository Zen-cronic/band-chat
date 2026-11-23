package com.kaungzinhein.bandchat

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions

// The Android app's Firebase registration in the bandchat-hybrid-2026 project. Like the web config in
// src/ai/firebase-config.ts, these values are public by design; App Check protects the backend.
object FirebaseSetup {
    const val PROJECT_ID = "bandchat-hybrid-2026"
    private const val APP_ID = "1:713145698985:android:dc426c19ce628d0991f7b8"
    private const val API_KEY = "AIzaSyCr2l_ZbxCAX4nWUf3BkfEpvG3pxsZ-2xw"
    private const val SENDER_ID = "713145698985"

    fun init(context: Context) {
        if (FirebaseApp.getApps(context).isNotEmpty()) return
        val options = FirebaseOptions.Builder()
            .setApiKey(API_KEY)
            .setApplicationId(APP_ID)
            .setProjectId(PROJECT_ID)
            .setGcmSenderId(SENDER_ID)
            .setStorageBucket("$PROJECT_ID.firebasestorage.app")
            .build()
        FirebaseApp.initializeApp(context, options)
        // Debug builds use the App Check debug provider, release builds Play Integrity (src/debug, src/release)
        AppCheckSetup.install()
    }
}
