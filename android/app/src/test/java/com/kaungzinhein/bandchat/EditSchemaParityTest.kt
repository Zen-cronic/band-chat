package com.kaungzinhein.bandchat

import com.google.firebase.ai.type.JsonSchema
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

// The KSP-generated schema for EditRequest must match android/schema/edit-request.json, which the web's
// editSchema("device") is also checked against (test/android-schema-parity.test.ts).
class EditSchemaParityTest {
    private val fixture: JsonObject = Json.parseToJsonElement(File(System.getProperty("editFixture")!!).readText()).jsonObject

    private fun prop(s: JsonSchema<*>): JsonObject = buildJsonObject {
        val type = s.type.lowercase()
        put("type", type)
        s.enum?.let { values -> put("enum", JsonArray(values.map { JsonPrimitive(it) })) }
        if (type == "integer") {
            s.minimum?.let { put("minimum", it.toInt()) }
            s.maximum?.let { put("maximum", it.toInt()) }
        }
    }

    private fun normalize(schema: JsonSchema<*>): JsonElement = buildJsonObject {
        put("properties", JsonObject(schema.properties!!.mapValues { (_, v) -> prop(v) }))
        put("required", JsonArray(schema.required!!.sorted().map { JsonPrimitive(it) }))
    }

    @Test
    fun kotlinGenerableMatchesTheSharedFixture() {
        val expected = JsonObject(fixture.filterKeys { it != "comment" })
        assertEquals(expected, normalize(EditRequest.firebaseAISchema()))
    }

    @Test
    fun theProducerSchemaConvertsFromTheWebJson() {
        val web = """{"type":"object","properties":{"title":{"type":"string","maxLength":40},"tempo":{"type":"integer","minimum":40,"maximum":200},
          "sections":{"type":"array","minItems":1,"maxItems":10,"items":{"type":"object","properties":{"name":{"type":"string","enum":["intro","verse"]},
          "fill":{"type":"boolean"}},"required":["name","fill"]}}},"required":["title","tempo","sections"]}"""
        val s = SchemaJson.from(Json.parseToJsonElement(web).jsonObject)
        assertEquals("object", s.type.lowercase())
        assertEquals(listOf("sections", "tempo", "title"), s.required!!.sorted())
        val sections = s.properties!!["sections"]!!
        assertEquals(10, sections.maxItems)
        assertEquals(listOf("intro", "verse"), sections.items!!.properties!!["name"]!!.enum)
        assertEquals(200.0, s.properties!!["tempo"]!!.maximum)
    }
}
