import FirebaseAILogic
import Foundation

/// The two cloud jobs the page asks the app for. Messages are read in the cloud on iPhone: Apple's on-device
/// model, asked the same question, got 30 and then 18 of 50 right in our test, so it isn't used.
enum NativeAI {
  static let editModel = "gemini-3.5-flash-lite"
  static let produceModel = "gemini-3.5-flash-lite"

  enum Kind: String { case edit, produce }

  static func modelName(_ kind: Kind) -> String { kind == .edit ? editModel : produceModel }

  /// Sends the page's prompt to the cloud model with the matching JSON schema and returns the JSON text.
  static func ask(_ kind: Kind, prompt: String) async throws -> String {
    let ai = FirebaseAI.firebaseAI(backend: .googleAI())
    let config = GenerationConfig(responseMIMEType: "application/json", responseSchema: kind == .edit ? editSchema : arrangementSchema)
    let model = ai.generativeModel(modelName: modelName(kind), generationConfig: config)
    let response = try await model.generateContent(prompt)
    guard let text = response.text else { throw NSError(domain: "BandChat", code: 1, userInfo: [NSLocalizedDescriptionKey: "empty answer"]) }
    return text
  }

  // The same shapes as the web app's schemas (src/ai/intent-prompt.ts editSchema, src/music/schema.ts).
  static let level = Schema.integer(minimum: -2, maximum: 2)

  static let editSchema = Schema.object(
    properties: [
      "member": .enumeration(values: ["drums", "bass", "keys", "lead", "everyone"]),
      "density": level,
      "register": level,
      "swing": level,
      "brightness": level,
      "mood": .enumeration(values: ["unchanged", "happy", "sad", "calm", "tense", "dreamy"]),
      "reply": .string(),
    ],
    propertyOrdering: ["member", "density", "register", "swing", "brightness", "mood", "reply"]
  )

  static let arrangementSchema = Schema.object(
    properties: [
      "title": .string(),
      "key": .string(),
      "tempo": .integer(minimum: 40, maximum: 200),
      "reply": .string(),
      "sections": .array(
        items: .object(
          properties: [
            "name": .enumeration(values: ["intro", "verse", "prechorus", "chorus", "bridge", "breakdown", "drop", "outro"]),
            "bars": .integer(minimum: 1, maximum: 32),
            "instruments": .array(items: .enumeration(values: ["drums", "bass", "keys", "lead"]), minItems: 1, maxItems: 4),
            "energy": .enumeration(values: ["low", "medium", "high"]),
            "fill": .boolean(),
          ],
          propertyOrdering: ["name", "bars", "instruments", "energy", "fill"]
        ),
        minItems: 1, maxItems: 10
      ),
    ],
    propertyOrdering: ["title", "key", "tempo", "sections", "reply"]
  )
}
