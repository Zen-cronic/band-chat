package com.kaungzinhein.bandchat

import com.google.firebase.ai.type.JsonSchema
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

// Turns a plain JSON schema from the web code (the Producer's ARRANGEMENT_SCHEMA) into the SDK's JsonSchema.
// Only for cloud calls: on-device and hybrid calls need a @Generable class instead.
object SchemaJson {
    fun from(node: JsonObject): JsonSchema<*> {
        val type = node["type"]?.jsonPrimitive?.content
        val description = node["description"]?.jsonPrimitive?.content
        return when (type) {
            "object" -> {
                val props = node["properties"]?.jsonObject ?: JsonObject(emptyMap())
                val required = node["required"]?.jsonArray?.map { it.jsonPrimitive.content }?.toSet() ?: emptySet()
                JsonSchema.obj(
                    properties = props.mapValues { (_, v) -> from(v.jsonObject) },
                    optionalProperties = props.keys.filterNot { it in required },
                    description = description,
                )
            }
            "array" -> JsonSchema.array(
                items = from(node["items"]!!.jsonObject),
                description = description,
                minItems = node["minItems"]?.jsonPrimitive?.intOrNull,
                maxItems = node["maxItems"]?.jsonPrimitive?.intOrNull,
            )
            "string" -> {
                val values = (node["enum"] as? JsonArray)?.map { it.jsonPrimitive.content }
                if (values != null) JsonSchema.enumeration(values, description) else JsonSchema.string(description)
            }
            "integer" -> JsonSchema.integer(
                description = description,
                minimum = (node["minimum"] as? JsonPrimitive)?.doubleOrNull,
                maximum = (node["maximum"] as? JsonPrimitive)?.doubleOrNull,
            )
            "number" -> JsonSchema.double(
                description = description,
                minimum = (node["minimum"] as? JsonPrimitive)?.doubleOrNull,
                maximum = (node["maximum"] as? JsonPrimitive)?.doubleOrNull,
            )
            "boolean" -> JsonSchema.boolean(description)
            else -> error("unsupported schema type: $type")
        }
    }

    @Suppress("unused")
    private fun JsonPrimitive.flag() = booleanOrNull ?: false
}
