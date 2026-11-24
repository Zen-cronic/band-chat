import FirebaseCore
import FirebaseRemoteConfig
import Foundation

/// The cloud model names, from Remote Config, with the same keys and default as the web and Android apps
/// (src/ai/models.ts, Models.kt). A session keeps the names it started with, so every reply names the model that
/// answered; a value fetched during a session is used from the next launch.
enum ModelNames {
  static let editKey = "bandchat_jam_cloud_model"
  static let produceKey = "bandchat_producer_model"
  static let fallback = "gemini-3.5-flash-lite"
  private static let nextPrefix = "next."

  /// Only Gemini model names, and never a hydrogen model: the same names src/ai/model-names.ts accepts. The class is
  /// spelled out because \w here would also take any Unicode letter and joiner, where the web's \w is ASCII only.
  static func safe(_ name: String?) -> String {
    guard let name, name.range(of: #"^gemini-[A-Za-z0-9_.-]+$"#, options: .regularExpression) != nil,
          name.range(of: "hydrogen", options: .caseInsensitive) == nil else { return fallback }
    return name
  }

  /// This session's names: what the last fetch saved, or the default.
  static let edit = safe(UserDefaults.standard.string(forKey: nextPrefix + editKey))
  static let produce = safe(UserDefaults.standard.string(forKey: nextPrefix + produceKey))

  /// Fetches the names for the next launch. Call after FirebaseApp.configure(). Without a Firebase app it does nothing.
  static func fetchForNextLaunch() {
    _ = (edit, produce) // fix this session's names before anything is fetched
    guard FirebaseApp.app() != nil else { return }
    let rc = RemoteConfig.remoteConfig()
    let settings = RemoteConfigSettings()
    settings.minimumFetchInterval = 3600
    rc.configSettings = settings
    rc.setDefaults([editKey: fallback as NSObject, produceKey: fallback as NSObject])
    rc.fetchAndActivate { _, error in
      guard error == nil else { return }
      let config = RemoteConfig.remoteConfig()
      for key in [editKey, produceKey] {
        UserDefaults.standard.set(safe(config.configValue(forKey: key).stringValue), forKey: nextPrefix + key)
      }
    }
  }
}
