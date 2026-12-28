// The songs that played. The engine writes them down (src/history.js); here they are a menu of the latest
// ones and a window with all of them, which shows the same list as the website.

import AppKit
import WebKit

struct PlayedSong {
    let title: String, artist: String, at: Date, links: [(name: String, url: URL)]

    init?(_ o: [String: Any]) {
        guard let title = o["title"] as? String, let at = (o["at"] as? NSNumber)?.doubleValue else { return nil }
        self.title = title; artist = o["artist"] as? String ?? ""; self.at = Date(timeIntervalSince1970: at / 1000)
        links = (o["links"] as? [[String]] ?? []).compactMap { l in
            guard l.count == 2, let u = URL(string: l[1]), u.scheme == "https" else { return nil }
            return (l[0], u)
        }
    }
    var name: String { artist.isEmpty ? title : "\(title) - \(artist)" }
    var menuTitle: String { name.count > 58 ? String(name.prefix(56)).trimmingCharacters(in: .whitespaces) + "\u{2026}" : name }
}

final class HistoryWindow: NSObject, WKNavigationDelegate, NSWindowDelegate {
    private var window: NSWindow?, web: WKWebView?
    private let scheme: EngineScheme
    init(scheme: EngineScheme) { self.scheme = scheme }

    func show() {
        if window == nil {
            let view = WKWebView(frame: .zero, configuration: WallpaperView.configuration(scheme))
            view.navigationDelegate = self
            view.setValue(false, forKey: "drawsBackground")
            let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 440, height: 620), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
            w.title = "Songs played"; w.appearance = NSAppearance(named: .darkAqua)
            w.backgroundColor = NSColor(srgbRed: 12 / 255, green: 12 / 255, blue: 14 / 255, alpha: 1)
            w.minSize = NSSize(width: 340, height: 320); w.isReleasedWhenClosed = false; w.delegate = self
            w.contentView = view; w.center(); w.setFrameAutosaveName("SongsPlayed")
            window = w; web = view
            view.load(URLRequest(url: URL(string: "\(EngineScheme.scheme)://app/history.html")!))
        }
        NSApp.activate(ignoringOtherApps: true)
        window?.makeKeyAndOrderFront(nil)
    }
    func js(_ script: String, done: @escaping (Any?) -> Void) { if let web { web.evaluateJavaScript(script) { v, _ in done(v) } } else { done(nil) } }

    func windowWillClose(_ note: Notification) { web?.navigationDelegate = nil; web = nil; window = nil }   // nothing is kept running behind a closed window

    /// The page itself loads here; a link to a song opens in the browser.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if url.scheme == EngineScheme.scheme { decisionHandler(.allow); return }
        if url.scheme == "https", action.navigationType == .linkActivated { NSWorkspace.shared.open(url) }
        decisionHandler(.cancel)
    }
}
