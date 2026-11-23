package com.kaungzinhein.bandchat

import com.google.firebase.appcheck.FirebaseAppCheck
import com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory

// Debug builds only: the App Check debug provider. Its token must be registered for the Android app
// (logcat prints it on first launch). Release builds never contain this provider.
object AppCheckSetup {
    const val PROVIDER = "debug"
    fun install() {
        FirebaseAppCheck.getInstance().installAppCheckProviderFactory(DebugAppCheckProviderFactory.getInstance())
    }
}
