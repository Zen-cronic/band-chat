import SwiftUI
import UniformTypeIdentifiers
import WebKit

/// Shows the bundled web app (Web/) in a web view, served from a private bandchat:// address, and gives the page
/// `window.bandChatNative` so it can ask the app for cloud replies.
struct BandWebView: UIViewRepresentable {
  func makeCoordinator() -> Bridge { Bridge() }

  func makeUIView(context: Context) -> WKWebView {
    let config = WKWebViewConfiguration()
    config.setURLSchemeHandler(BundleSchemeHandler(), forURLScheme: "bandchat")
    config.allowsInlineMediaPlayback = true
    config.mediaTypesRequiringUserActionForPlayback = []
    let controller = config.userContentController
    controller.addScriptMessageHandler(context.coordinator, contentWorld: .page, name: "bandchat")
    controller.addUserScript(WKUserScript(source: Bridge.installScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    let view = WKWebView(frame: .zero, configuration: config)
    view.isOpaque = false
    view.backgroundColor = .clear
    view.scrollView.contentInsetAdjustmentBehavior = .never
    #if DEBUG
      view.isInspectable = true
    #endif
    #if DEBUG
      view.navigationDelegate = context.coordinator
    #endif
    view.load(URLRequest(url: URL(string: "bandchat://app/index.html")!))
    return view
  }

  func updateUIView(_ uiView: WKWebView, context: Context) {}

  /// Answers the page's `bandChatNative.ask(kind, prompt)` with the cloud model's JSON text.
  final class Bridge: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
    #if DEBUG
      /// Debug only: `-runSmoke` sends two messages and asks for a song through the real page, starts the sound,
      /// plays the song, and prints the band's log, so the whole path can be checked on the Simulator.
      func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard ProcessInfo.processInfo.arguments.contains("-runSmoke") else { return }
        let script = """
        for (let i = 0; i < 100 && !window.bandChat; i++) await new Promise((r) => setTimeout(r, 100));
        const t0 = performance.now();
        await window.bandChat.send('@gus bouncier');
        await window.bandChat.send('the bass is too quiet to hear');
        await window.bandChat.send('@otis like a rainy walk to school');
        await window.bandChat.send('@producer make it a song');
        const song = [...document.querySelectorAll('.song-title')].map(e => e.textContent);
        await window.bandChat.band.engine.start();
        const playing = window.bandChat.band.engine.playing;
        window.bandChat.band.engine.stop();
        return JSON.stringify({ ms: Math.round(performance.now() - t0), song, playing,
          log: window.bandLog.map(e => ({ m: e.message, source: e.source, ms: e.ms, err: e.error, member: e.edit && e.edit.member, mood: e.edit && e.edit.mood })),
          lines: [...document.querySelectorAll('.ran')].map(e => e.textContent) });
        """
        Task { @MainActor in
          do {
            let result = try await webView.callAsyncJavaScript(script, contentWorld: .page)
            print("SMOKE_RESULT \(result ?? "nil")")
          } catch {
            print("SMOKE_ERROR \(error)")
          }
        }
      }
    #endif

    static var installScript: String { """
    window.bandChatNative = {
      platform: "ios",
      ask: (kind, prompt) => window.webkit.messageHandlers.bandchat.postMessage({ kind, prompt }),
      model: (kind) => kind === "who" ? "\(NativeAI.whoModel)" : kind === "edit" ? "\(NativeAI.editModel)" : "\(NativeAI.produceModel)",
      onDevice: \(NativeAI.onDeviceAvailable ? "true" : "false"),
      share: (name, base64, mime) => window.webkit.messageHandlers.bandchat.postMessage({ kind: "share", name, base64, mime }),
    };
    """ }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
      if let body = message.body as? [String: Any], body["kind"] as? String == "share" {
        return await share(body, from: message.webView)
      }
      guard let body = message.body as? [String: Any],
            let kindName = body["kind"] as? String, let kind = NativeAI.Kind(rawValue: kindName),
            let prompt = body["prompt"] as? String else {
        return (nil, "The page sent a request the app doesn't understand.")
      }
      do {
        return (try await NativeAI.ask(kind, prompt: prompt), nil)
      } catch {
        // The page turns this into one plain clause (rate limit, App Check or offline).
        return (nil, String(describing: error))
      }
    }

    /// Writes a file the page made (a MIDI loop or song) to a temporary folder and opens the share sheet for it.
    @MainActor
    private func share(_ body: [String: Any], from webView: WKWebView?) async -> (Any?, String?) {
      guard let base64 = body["base64"] as? String, let data = Data(base64Encoded: base64),
            let rawName = body["name"] as? String else {
        return (nil, "The page sent a file the app can't read.")
      }
      let name = rawName.replacingOccurrences(of: "/", with: "-")
      let url = FileManager.default.temporaryDirectory.appendingPathComponent(name.isEmpty ? "band-chat.mid" : name)
      do {
        try data.write(to: url, options: .atomic)
      } catch {
        return (nil, String(describing: error))
      }
      guard let presenter = webView?.window?.rootViewController else { return (nil, "No screen to show the share sheet on.") }
      let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
      sheet.popoverPresentationController?.sourceView = webView
      var top = presenter
      while let next = top.presentedViewController { top = next }
      top.present(sheet, animated: true)
      return (true, nil)
    }
  }
}

/// Serves files from the app bundle's Web folder at bandchat://app/<path>.
final class BundleSchemeHandler: NSObject, WKURLSchemeHandler {
  private let root = Bundle.main.url(forResource: "Web", withExtension: nil)

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    guard let url = task.request.url, let root else { return task.didFailWithError(URLError(.fileDoesNotExist)) }
    var path = url.path.removingPercentEncoding ?? url.path
    if path.isEmpty || path == "/" { path = "/index.html" }
    let file = root.appendingPathComponent(String(path.dropFirst())).standardizedFileURL
    // Only files inside Web/ (a sibling such as WebX/ doesn't count).
    guard file.path.hasPrefix(root.standardizedFileURL.path + "/"), let data = try? Data(contentsOf: file) else {
      return task.didFailWithError(URLError(.fileDoesNotExist))
    }
    let mime = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
    let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                                   headerFields: ["Content-Type": mime, "Content-Length": String(data.count)])!
    task.didReceive(response)
    task.didReceive(data)
    task.didFinish()
  }

  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
