import AVFoundation
import FirebaseAppCheck
import FirebaseCore
import SwiftUI

/// Jamigo on iPhone: the band, the chat and the sound are the same web app, shown in a web view.
/// The app reads each message and plans each song with Firebase AI Logic in the cloud, protected by App Check.
@main
struct BandChatApp: App {
  init() {
    // The band is the app's sound, so it plays with the silent switch on.
    try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
    #if DEBUG
      // The Simulator and Xcode installs use a registered debug token (AppCheckDebugToken in the scheme).
      AppCheck.setAppCheckProviderFactory(AppCheckDebugProviderFactory())
    #else
      AppCheck.setAppCheckProviderFactory(BandChatAppCheckProviderFactory())
    #endif
    if let path = Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist", inDirectory: "Config"),
       let options = FirebaseOptions(contentsOfFile: path) {
      FirebaseApp.configure(options: options)
      ModelNames.fetchForNextLaunch()
      #if DEBUG
        print("[models] edit=\(ModelNames.edit) produce=\(ModelNames.produce)")
      #endif
    } else {
      // Without the config the band still plays; cloud replies will say they failed.
      print("[firebase] Config/GoogleService-Info.plist missing")
    }
  }

  var body: some Scene {
    WindowGroup {
      BandWebView()
        .ignoresSafeArea(.container, edges: .bottom)
        .background(Color(red: 0.929, green: 0.929, blue: 0.922))
    }
  }
}

/// Release builds attest with Apple's App Attest. The app targets iOS 26, where App Attest is always present.
final class BandChatAppCheckProviderFactory: NSObject, AppCheckProviderFactory {
  func createProvider(with app: FirebaseApp) -> AppCheckProvider? {
    AppAttestProvider(app: app)
  }
}
