package com.kaungzinhein.bandchat

import com.google.firebase.appcheck.FirebaseAppCheck
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory

// Release builds: App Check with Play Integrity.
object AppCheckSetup {
    const val PROVIDER = "play-integrity"
    fun install() {
        FirebaseAppCheck.getInstance().installAppCheckProviderFactory(PlayIntegrityAppCheckProviderFactory.getInstance())
    }
}
