package com.kaungzinhein.bandchat

import com.google.firebase.ai.annotations.Generable
import com.google.firebase.ai.annotations.Guide
import kotlinx.serialization.Serializable

// What a band member hears in a message. This mirrors editSchema("device") in src/ai/intent-prompt.ts;
// schema/edit-request.json is checked against both (EditSchemaParityTest here, test/android-schema-parity.test.ts in TS).
// The enum constants are lower case on purpose: their names are the values the model writes.

@Suppress("EnumEntryName")
@Serializable
enum class Member { drums, bass, keys, lead, everyone }

@Suppress("EnumEntryName")
@Serializable
enum class Mood { unchanged, happy, sad, calm, tense, dreamy }

@Serializable
@Generable(description = "Who a band message is for, and which way four settings of their part move")
data class EditRequest(
    @Guide(description = "The one band member the message is for, or everyone")
    val member: Member,
    @Guide(description = "More notes (positive) or fewer (negative)", minimum = -2.0, maximum = 2.0)
    val density: Int,
    @Guide(description = "Higher notes (positive) or lower (negative)", minimum = -2.0, maximum = 2.0)
    val register: Int,
    @Guide(description = "Bouncier (positive) or straighter (negative)", minimum = -2.0, maximum = 2.0)
    val swing: Int,
    @Guide(description = "Punchier and brighter (positive) or softer and darker (negative)", minimum = -2.0, maximum = 2.0)
    val brightness: Int,
    @Guide(description = "The mood, or unchanged")
    val mood: Mood,
    @Guide(description = "One short friendly line from that band member, under 12 words")
    val reply: String,
) {
    companion object
}
