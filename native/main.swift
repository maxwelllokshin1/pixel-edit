import Cocoa
import UniformTypeIdentifiers
import WebKit

let projectType = UTType(exportedAs: "local.pixeledit.project", conformingTo: .data)

final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
    var window: NSWindow!
    var web: WKWebView!
    var ready = false, mayClose = false
    var pending: URL?

    func applicationDidFinishLaunching(_ note: Notification) {
        buildMenu()
        let config = WKWebViewConfiguration()
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "pixel")
        web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1240, height: 860), configuration: config)
        web.navigationDelegate = self
        window = NSWindow(contentRect: web.frame, styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Pixel Edit"
        window.minSize = NSSize(width: 1000, height: 640)
        window.contentView = web
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.center()
        window.setFrameAutosaveName("main")
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(web)
        NSApp.activate(ignoringOtherApps: true)
        let page = Bundle.main.resourceURL!.appendingPathComponent("web/index.html")
        web.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        ready = true
        var file: Any = NSNull()
        if let url = pending {
            pending = nil
            do { file = try payload(url) } catch { NSAlert(error: error).runModal() }
        }
        web.callAsyncJavaScript("await PE.start(f)", arguments: ["f": file], in: nil, in: .page) { _ in }
    }
    // The editor only ever shows its own page.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url?.isFileURL == true && action.navigationType == .other ? .allow : .cancel)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { ready = false; webView.reload() }

    // MARK: Closing

    func windowShouldClose(_ sender: NSWindow) -> Bool { NSApp.terminate(nil); return false }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if mayClose || !ready { return .terminateNow }
        web.callAsyncJavaScript("return await PE.canClose()", arguments: [:], in: nil, in: .page) { result in
            if case .success(let v) = result, (v as? Bool) == false { return }
            self.mayClose = true
            NSApp.terminate(nil)
        }
        return .terminateCancel
    }

    // MARK: Files

    func application(_ app: NSApplication, open urls: [URL]) {
        guard let url = urls.first else { return }
        if ready { openURL(url) } else { pending = url }
    }
    func payload(_ url: URL) throws -> [String: Any] {
        ["name": url.lastPathComponent, "path": url.path, "data": try Data(contentsOf: url).base64EncodedString()]
    }
    func openURL(_ url: URL) {
        do { web.callAsyncJavaScript("await PE.openFile(f)", arguments: ["f": try payload(url)], in: nil, in: .page) { _ in } }
        catch { NSAlert(error: error).runModal() }
    }

    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage, replyHandler reply: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, let m = message.body as? [String: Any], let action = m["a"] as? String else { return reply(nil, "Bad message") }
        switch action {
        case "state":
            let dirty = m["dirty"] as? Bool ?? false
            window.title = (m["name"] as? String ?? "Untitled") + " - Pixel Edit"
            window.isDocumentEdited = dirty
            window.representedURL = (m["path"] as? String).map { URL(fileURLWithPath: $0) }
            reply(nil, nil)
        case "open":
            let panel = NSOpenPanel()
            panel.allowedContentTypes = m["kind"] as? String == "palette"
                ? ["hex", "gpl", "pal", "txt", "png", "gif"].compactMap { UTType(filenameExtension: $0) }
                : (m["project"] as? Bool == true ? [projectType] : []) + [.png, .jpeg, .gif, .bmp, .webP, .tiff, .heic]
            panel.beginSheetModal(for: window) { r in
                guard r == .OK, let url = panel.url else { return reply(nil, nil) }
                do { reply(try self.payload(url), nil) } catch { reply(nil, error.localizedDescription) }
            }
        case "save":
            guard let text = m["data"] as? String, let data = Data(base64Encoded: text), let ext = m["ext"] as? String else { return reply(nil, "Nothing to save") }
            func write(_ url: URL) {
                do {
                    try data.write(to: url, options: .atomic)
                    if let side = m["side"] as? String {
                        let json = url.deletingPathExtension().appendingPathExtension("json")
                        let name = url.lastPathComponent.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"")
                        if mayReplace(json) { try side.replacingOccurrences(of: "__IMAGE__", with: name).write(to: json, atomically: true, encoding: .utf8) }
                    }
                    if ext == "pixeledit" { NSDocumentController.shared.noteNewRecentDocumentURL(url) }
                    reply(["path": url.path, "name": url.deletingPathExtension().lastPathComponent], nil)
                } catch { reply(nil, error.localizedDescription) }
            }
            if let path = m["path"] as? String { return write(URL(fileURLWithPath: path)) }
            let panel = NSSavePanel()
            panel.allowedContentTypes = [ext == "png" ? .png : ext == "gif" ? .gif : ext == "hex" ? (UTType(filenameExtension: "hex") ?? .data) : projectType]
            panel.nameFieldStringValue = (m["name"] as? String ?? "Untitled") + "." + ext
            panel.beginSheetModal(for: window) { r in
                if r == .OK, let url = panel.url { write(url) } else { reply(nil, nil) }
            }
        case "openPath":
            guard let path = m["path"] as? String else { return reply(nil, "No file") }
            reply(try? payload(URL(fileURLWithPath: path)), nil)
        case "prefsRead", "safeRead":
            reply(try? String(contentsOf: support(action == "safeRead" ? "recovery.json" : "settings.json"), encoding: .utf8), nil)
        case "prefsWrite", "safeWrite":
            do {
                try (m["text"] as? String ?? "").write(to: support(action == "safeWrite" ? "recovery.json" : "settings.json"), atomically: true, encoding: .utf8)
                reply(nil, nil)
            } catch { reply(nil, error.localizedDescription) }
        case "safeClear":
            if let url = try? support("recovery.json") { try? FileManager.default.removeItem(at: url) }
            reply(nil, nil)
        case "copy":
            guard let text = m["data"] as? String, let data = Data(base64Encoded: text) else { return reply(nil, "Nothing to copy") }
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setData(data, forType: .png)
            reply(nil, nil)
        case "paste":
            let board = NSPasteboard.general
            let png = board.data(forType: .png) ?? board.data(forType: .tiff).flatMap { NSBitmapImageRep(data: $0)?.representation(using: .png, properties: [:]) }
            reply(png.map { ["data": $0.base64EncodedString()] }, nil)
        default: reply(nil, "Unknown action")
        }
    }

    // Settings and the recovery copy live in ~/Library/Application Support/Pixel Edit.
    func support(_ name: String) throws -> URL {
        let dir = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("Pixel Edit")
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent(name)
    }
    func mayReplace(_ url: URL) -> Bool {
        guard FileManager.default.fileExists(atPath: url.path) else { return true }
        let alert = NSAlert()
        alert.messageText = "Replace \"\(url.lastPathComponent)\"?"
        alert.informativeText = "A data file with this name is already there."
        alert.addButton(withTitle: "Replace"); alert.addButton(withTitle: "Keep the old one")
        return alert.runModal() == .alertFirstButtonReturn
    }

    // MARK: Menus

    let textActions: [String: Selector] = ["undo": Selector(("undo:")), "redo": Selector(("redo:")), "cut": #selector(NSText.cut(_:)), "copy": #selector(NSText.copy(_:)), "paste": #selector(NSText.paste(_:)), "selectAll": #selector(NSText.selectAll(_:))]
    @objc func command(_ item: NSMenuItem) {
        guard ready, window.attachedSheet == nil, let name = item.representedObject as? String else { return }
        web.callAsyncJavaScript("return PE.menu(n)", arguments: ["n": name], in: nil, in: .page) { result in
            if case .success(let v) = result, (v as? String) == "text", let action = self.textActions[name] { NSApp.sendAction(action, to: nil, from: item) }
        }
    }
    func buildMenu() {
        let bar = NSMenu()
        func menu(_ title: String, _ items: [NSMenuItem]) {
            let holder = NSMenuItem(), m = NSMenu(title: title)
            items.forEach(m.addItem); holder.submenu = m; bar.addItem(holder)
        }
        func cmd(_ title: String, _ name: String, _ key: String = "", _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
            let i = NSMenuItem(title: title, action: #selector(command(_:)), keyEquivalent: key)
            i.target = self; i.representedObject = name; i.keyEquivalentModifierMask = mods; return i
        }
        func sys(_ title: String, _ action: Selector, _ key: String = "", _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
            let i = NSMenuItem(title: title, action: action, keyEquivalent: key); i.keyEquivalentModifierMask = mods; return i
        }
        let line = { NSMenuItem.separator() }
        menu("Pixel Edit", [sys("About Pixel Edit", #selector(NSApplication.orderFrontStandardAboutPanel(_:))), cmd("Shortcuts…", "keys", ","), line(), sys("Hide Pixel Edit", #selector(NSApplication.hide(_:)), "h"), sys("Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]), line(), sys("Quit Pixel Edit", #selector(NSApplication.terminate(_:)), "q")])
        menu("File", [cmd("Start Screen", "start", "n", [.command, .shift]), cmd("New…", "new", "n"), cmd("Open…", "open", "o"), cmd("Add Picture…", "import", "i"), line(), cmd("Save", "save", "s"), cmd("Save As…", "saveAs", "s", [.command, .shift]), cmd("Export PNG…", "export", "e"), cmd("Make GIF…", "gif", "e", [.command, .shift]), cmd("Export Sprite Sheet…", "sheet"), line(), sys("Close", #selector(NSWindow.performClose(_:)), "w")])
        menu("Edit", [cmd("Undo", "undo", "z"), cmd("Redo", "redo", "z", [.command, .shift]), line(), cmd("Cut", "cut", "x"), cmd("Copy", "copy", "c"), cmd("Paste", "paste", "v"), line(), cmd("Select All", "selectAll", "a"), cmd("Deselect", "deselect", "d"), line(), cmd("Swap Color…", "recolor"), cmd("Choose Palette…", "palettes")])
        menu("Image", [cmd("Resize…", "resize", "r"), cmd("Crop to Selection", "crop"), line(), cmd("Flip Sideways", "flipH"), cmd("Flip Upside Down", "flipV"), cmd("Rotate", "rotate")])
        menu("Animation", [cmd("Play or Stop", "play"), line(), cmd("Add Empty Frame", "frameAdd"), cmd("Copy Frame", "frameDup"), cmd("Delete Frame", "frameDel"), cmd("Name Frames…", "nameFrames"), cmd("Show Layer in Every Frame", "shareLayer"), line(), cmd("Previous Frame", "framePrev"), cmd("Next Frame", "frameNext")])
        menu("View", [cmd("Zoom In", "zoomIn", "="), cmd("Zoom Out", "zoomOut", "-"), cmd("Fit", "fit", "0"), cmd("Grid", "grid", "'"), cmd("Tile Mode", "tile", "t"), cmd("Actual Size Preview", "mini"), line(), sys("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])])
        menu("Window", [sys("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), sys("Zoom", #selector(NSWindow.performZoom(_:)))])
        NSApp.mainMenu = bar
    }
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
