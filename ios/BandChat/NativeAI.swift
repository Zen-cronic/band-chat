import FirebaseAILogic
import FirebaseCore
import Foundation
import FoundationModels

/// What the page asks the app for. The read is split on iPhone: Apple's on-device model, through Firebase AI Logic,
/// picks who a message is for and its mood ("who", right on 43 of 43 test messages that don't start with "@name"). Gemini in the cloud reads how
/// the settings move ("edit"), which Apple's model got right only 18 and 30 of 50 times. The Producer is cloud only.
enum NativeAI {
  // Cloud model names from Remote Config, fixed for the session (ModelNames.swift).
  static var editModel: String { ModelNames.edit }
  static var produceModel: String { ModelNames.produce }
  static let whoModel = "Apple's on-device model"

  enum Kind: String { case edit, produce, who }

  static func modelName(_ kind: Kind) -> String {
    switch kind {
    case .edit: editModel
    case .produce: produceModel
    case .who: whoModel
    }
  }

  /// Apple Intelligence is on and the model is ready on this device.
  static var onDeviceAvailable: Bool {
    if case .available = FirebaseAI.SystemLanguageModel.default.availability { return true }
    return false
  }

  /// Sends the page's prompt to the cloud model with the matching JSON schema and returns the JSON text.
  static func ask(_ kind: Kind, prompt: String) async throws -> String {
    // Without Config/GoogleService-Info.plist there is no Firebase app; fail the reply instead of crashing.
    guard FirebaseApp.app() != nil else {
      throw NSError(domain: "BandChat", code: 2, userInfo: [NSLocalizedDescriptionKey: "Firebase isn't configured in this build"])
    }
    let ai = FirebaseAI.firebaseAI(backend: .googleAI())
    if kind == .who { return try await who(ai, prompt: prompt) }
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

/// The answer shape Apple's model fills on the device, in the same field order as the web schema. Only `member` and
/// `mood` are used; the settings come from the cloud.
@Generable
struct EditIntent {
  @Guide(.anyOf(["drums", "bass", "keys", "lead", "everyone"]))
  var member: String
  @Guide(.range(-2...2))
  var density: Int
  @Guide(.range(-2...2))
  var register: Int
  @Guide(.range(-2...2))
  var swing: Int
  @Guide(.range(-2...2))
  var brightness: Int
  @Guide(.anyOf(["unchanged", "happy", "sad", "calm", "tense", "dreamy"]))
  var mood: String
  var reply: String
}

extension NativeAI {
  /// One fresh on-device session per message, greedy, as in the test that measured it.
  static func who(_ ai: FirebaseAI, prompt: String) async throws -> String {
    let session = ai.generativeModelSession(model: .systemModel())
    let options = FoundationModels.GenerationOptions(sampling: .greedy, maximumResponseTokens: 300)
    let r = try await session.respond(to: prompt, generating: EditIntent.self, options: options)
    let body: [String: Any] = ["member": r.content.member, "mood": r.content.mood, "density": 0, "register": 0, "swing": 0,
                               "brightness": 0, "reply": "", "modelVersion": r.rawResponse.modelVersion ?? ""]
    return String(data: try JSONSerialization.data(withJSONObject: body), encoding: .utf8) ?? "{}"
  }
}
