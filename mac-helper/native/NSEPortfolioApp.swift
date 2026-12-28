import AppKit
import Foundation
import UniformTypeIdentifiers
import WebKit

private struct Position: Decodable {
    let issuerId: String
    let symbol: String
    let industry: String
    let quantity: Int
    let averageCostInr: Double
}

private struct Snapshot: Decodable {
    let schemaVersion: Int
    let updatedAt: String
    let positions: [Position]
}

private enum LocalRunner {
    static func run(_ request: [String: Any]) throws -> Data {
        guard let executable = Bundle.main.resourceURL?.appendingPathComponent("portfolio-runner"),
              FileManager.default.isExecutableFile(atPath: executable.path) else {
            throw RunnerError.unavailable
        }
        let body = try JSONSerialization.data(withJSONObject: request)
        guard body.count <= 2_000_000 else { throw RunnerError.failed }
        let process = Process()
        process.executableURL = executable
        process.arguments = []
        process.environment = ["HOME": NSHomeDirectory(), "TMPDIR": NSTemporaryDirectory()]
        let input = Pipe()
        let output = Pipe()
        let errors = Pipe()
        process.standardInput = input
        process.standardOutput = output
        process.standardError = errors
        try process.run()
        DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + 10) {
            if process.isRunning { process.terminate() }
        }
        input.fileHandleForWriting.write(body)
        input.fileHandleForWriting.closeFile()
        var data = Data()
        while let part = try output.fileHandleForReading.read(upToCount: 65_536), !part.isEmpty {
            data.append(part)
            if data.count > 2_000_000 {
                process.terminate()
                throw RunnerError.failed
            }
        }
        _ = errors.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        guard process.terminationStatus == 0, data.count <= 2_000_000 else {
            throw RunnerError.failed
        }
        return data
    }

    enum RunnerError: LocalizedError {
        case unavailable, failed
        var errorDescription: String? {
            switch self {
            case .unavailable: "Local helper unavailable. Rebuild the app."
            case .failed: "Operation failed. Check inputs and portfolio passphrase."
            }
        }
    }
}

@MainActor private final class PortfolioController: NSObject, NSApplicationDelegate,
    NSTableViewDataSource, NSTableViewDelegate {
    private var window: NSWindow!
    private var table: NSTableView!
    private var status: NSTextField!
    private var passphrase: NSSecureTextField!
    private var positions: [Position] = []
    private var fields: [NSTextField] = []
    private var buttons: [NSButton] = []
    private var busy = false
    private var researchWindow: NSWindow?

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
        let menu = NSMenu()
        let appItem = NSMenuItem()
        menu.addItem(appItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "Quit NSE Portfolio", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu
        NSApp.mainMenu = menu

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 850, height: 600),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "NSE Research · Private Portfolio"
        window.center()
        window.contentView = makeContent()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        NSWorkspace.shared.notificationCenter.addObserver(self, selector: #selector(refresh(_:)),
            name: NSWorkspace.didWakeNotification, object: nil)
        status.stringValue = "Research needs no passphrase. Holdings are optional."
    }

    func applicationWillTerminate(_ notification: Notification) {
        NSWorkspace.shared.notificationCenter.removeObserver(self)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func numberOfRows(in tableView: NSTableView) -> Int { positions.count }

    func tableView(_ tableView: NSTableView, viewFor column: NSTableColumn?, row: Int) -> NSView? {
        guard let column, positions.indices.contains(row) else { return nil }
        let position = positions[row]
        let value: String
        switch column.identifier.rawValue {
        case "symbol": value = position.symbol + "  ·  " + position.issuerId
        case "industry": value = position.industry
        case "quantity": value = position.quantity.formatted()
        default: value = position.averageCostInr.formatted(.number.precision(.fractionLength(2)))
        }
        let text = NSTextField(labelWithString: value)
        text.font = .monospacedSystemFont(ofSize: 12, weight: .regular)
        text.textColor = .white
        text.lineBreakMode = .byTruncatingTail
        return text
    }

    private func label(_ text: String, size: CGFloat = 12, color: NSColor = .white) -> NSTextField {
        let view = NSTextField(labelWithString: text)
        view.font = .monospacedSystemFont(ofSize: size, weight: .medium)
        view.textColor = color
        return view
    }

    private func button(_ title: String, action: Selector) -> NSButton {
        let view = NSButton(title: title, target: self, action: action)
        buttons.append(view)
        return view
    }

    private func makeContent() -> NSView {
        let root = NSView()
        root.wantsLayer = true
        root.layer?.backgroundColor = NSColor(calibratedRed: 0.055, green: 0.075, blue: 0.085, alpha: 1).cgColor
        let header = NSStackView(views: [label("NSE / PRIVATE PORTFOLIO", size: 18),
                                         label("MAC ONLY", size: 11, color: .systemYellow)])
        header.orientation = .horizontal
        header.distribution = .equalSpacing
        status = label("Opening local portfolio…", color: .secondaryLabelColor)
        passphrase = NSSecureTextField()
        passphrase.placeholderString = "Choose a holdings passphrase, or enter your existing one"
        passphrase.font = .monospacedSystemFont(ofSize: 12, weight: .regular)
        let unlock = NSStackView(views: [passphrase,
            button("Open Holdings", action: #selector(refresh(_:))),
            button("Lock", action: #selector(lock(_:)))])
        unlock.orientation = .horizontal
        unlock.spacing = 8
        passphrase.widthAnchor.constraint(greaterThanOrEqualToConstant: 300).isActive = true
        let controls = NSStackView(views: [status, button("Open Research", action: #selector(openResearch(_:))),
                                           button("Find Research Key", action: #selector(findResearchKey(_:)))])
        controls.orientation = .horizontal
        controls.distribution = .fill
        controls.spacing = 12
        status.setContentHuggingPriority(.defaultLow, for: .horizontal)
        let portfolioControls = NSStackView(views: [button("Refresh Holdings", action: #selector(refresh(_:))),
                                                 button("Restore Backup…", action: #selector(restoreBackup(_:))),
                                                 button("Import CSV…", action: #selector(importCSV(_:)))])
        portfolioControls.orientation = .horizontal
        portfolioControls.spacing = 12

        table = NSTableView()
        table.headerView = NSTableHeaderView()
        table.rowHeight = 34
        table.backgroundColor = .clear
        table.gridStyleMask = .solidHorizontalGridLineMask
        table.gridColor = NSColor.white.withAlphaComponent(0.12)
        for (id, title, width) in [("symbol", "ISSUER", 240.0), ("industry", "INDUSTRY", 245.0),
                                   ("quantity", "SHARES", 100.0), ("cost", "AVG COST ₹", 140.0)] {
            let column = NSTableColumn(identifier: NSUserInterfaceItemIdentifier(id))
            column.title = title
            column.width = width
            table.addTableColumn(column)
        }
        table.delegate = self
        table.dataSource = self
        let scroll = NSScrollView()
        scroll.documentView = table
        scroll.hasVerticalScroller = true
        scroll.drawsBackground = false

        let captions = ["NSE symbol", "Shares owned", "Average cost ₹"]
        fields = captions.map { caption in
            let field = NSTextField()
            field.placeholderString = caption
            field.font = .monospacedSystemFont(ofSize: 12, weight: .regular)
            return field
        }
        let entry = NSStackView(views: fields + [button("Save", action: #selector(save(_:)))])
        entry.orientation = .horizontal
        entry.distribution = .fill
        entry.spacing = 8
        fields[0].widthAnchor.constraint(equalToConstant: 240).isActive = true
        fields[1].widthAnchor.constraint(equalToConstant: 125).isActive = true
        fields[2].widthAnchor.constraint(equalToConstant: 165).isActive = true
        let stack = NSStackView(views: [header, controls, unlock, portfolioControls, scroll,
                                        label("OPTIONAL HOLDINGS · WATCHLIST STOCKS NEED NO SHARES", size: 11, color: .systemYellow),
                                        entry,
                                        label("First save creates your encrypted portfolio. Keep its passphrase safe.",
                                              size: 10, color: .secondaryLabelColor),
                                        label("CSV: issuerId,symbol,industry,quantity,averageCostInr",
                                              size: 10, color: .secondaryLabelColor),
                                        label("Back up holdings.enc and holdings.salt together. No passphrase reset.",
                                              size: 10, color: .secondaryLabelColor)])
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 15
        stack.translatesAutoresizingMaskIntoConstraints = false
        root.addSubview(stack)
        for view in [header, unlock, controls, scroll, entry] {
            view.translatesAutoresizingMaskIntoConstraints = false
            view.widthAnchor.constraint(equalTo: stack.widthAnchor).isActive = true
        }
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 22),
            stack.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -22),
            stack.topAnchor.constraint(equalTo: root.topAnchor, constant: 22),
            stack.bottomAnchor.constraint(equalTo: root.bottomAnchor, constant: -22),
            scroll.heightAnchor.constraint(greaterThanOrEqualToConstant: 220)
        ])
        return root
    }

    private func setBusy(_ value: Bool) {
        busy = value
        buttons.forEach { $0.isEnabled = !value }
    }

    private func execute(_ request: [String: Any]) {
        guard !busy else { return }
        let secret = passphrase.stringValue
        guard secret.count >= 12 else {
            status.stringValue = "Enter at least 12 passphrase characters."
            return
        }
        var securedRequest = request
        securedRequest["passphrase"] = secret
        setBusy(true)
        status.stringValue = "Working locally…"
        DispatchQueue.global(qos: .userInitiated).async {
            let result: Result<Snapshot, Error>
            do {
                if request["command"] as? String != "list" { _ = try LocalRunner.run(securedRequest) }
                let data = try LocalRunner.run(["command": "list", "passphrase": secret])
                let snapshot = try JSONDecoder().decode(Snapshot.self, from: data)
                guard snapshot.schemaVersion == 1 else { throw LocalRunner.RunnerError.failed }
                result = .success(snapshot)
            } catch { result = .failure(error) }
            DispatchQueue.main.async {
                switch result {
                case .success(let snapshot):
                    self.positions = snapshot.positions
                    self.table.reloadData()
                    let folder = NSHomeDirectory() + "/Library/Application Support/NSE Research Workspace/holdings.enc"
                    self.status.stringValue = snapshot.positions.isEmpty && !FileManager.default.fileExists(atPath: folder)
                        ? "No holdings yet. First save sets your passphrase."
                        : "Stored on this Mac · \(snapshot.positions.count) positions · \(snapshot.updatedAt)"
                case .failure(let error):
                    self.status.stringValue = (error as? LocalizedError)?.errorDescription ?? "Local portfolio unavailable."
                }
                self.setBusy(false)
            }
        }
    }

    @objc private func refresh(_ sender: Any?) { execute(["command": "list"]) }

    @objc private func openResearch(_ sender: Any?) {
        if let researchWindow {
            researchWindow.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
            return
        }
        guard let url = URL(string: "https://new-markets-canary.vercel.app/private") else { return }
        let panel = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1180, height: 780),
                             styleMask: [.titled, .closable, .miniaturizable, .resizable],
                             backing: .buffered, defer: false)
        panel.title = "NSE Research · Owner Workspace"
        panel.isReleasedWhenClosed = false
        panel.center()
        let browser = WKWebView(frame: panel.contentView?.bounds ?? .zero)
        browser.autoresizingMask = [.width, .height]
        panel.contentView = browser
        self.researchWindow = panel
        browser.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData))
        panel.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    @objc private func findResearchKey(_ sender: Any?) {
        guard let location = Bundle.main.resourceURL?.appendingPathComponent("owner-token-path.txt"),
              let raw = try? String(contentsOf: location, encoding: .utf8) else {
            status.stringValue = "Research key location unavailable."
            return
        }
        let path = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard FileManager.default.fileExists(atPath: path) else {
            status.stringValue = "Research key file missing on this Mac."
            return
        }
        NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: path)])
        status.stringValue = "Open the selected key file. Paste it into Research."
    }

    @objc private func lock(_ sender: Any?) {
        guard !busy else { return }
        passphrase.stringValue = ""
        positions = []
        table.reloadData()
        status.stringValue = "Locked. Enter your passphrase to unlock."
    }

    @objc private func save(_ sender: Any?) {
        let symbol = fields[0].stringValue.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let existing = positions.first { $0.symbol == symbol }
        let issuerId = existing?.issuerId ?? symbol.replacingOccurrences(of: "&", with: "-AND-")
        execute(["command": "set", "position": ["issuerId": issuerId,
                 "symbol": symbol, "industry": existing?.industry ?? "Unclassified",
                 "quantity": Int(fields[1].stringValue) ?? 0,
                 "averageCostInr": Double(fields[2].stringValue) ?? -1]])
    }

    @objc private func restoreBackup(_ sender: Any?) {
        guard !busy else { return }
        let confirmation = NSAlert()
        confirmation.messageText = "Restore previous encrypted snapshot?"
        confirmation.informativeText = "This replaces the current portfolio. No automatic recovery occurs."
        confirmation.addButton(withTitle: "Restore")
        confirmation.addButton(withTitle: "Cancel")
        if confirmation.runModal() == .alertFirstButtonReturn {
            execute(["command": "restore-backup"])
        }
    }

    @objc private func importCSV(_ sender: Any?) {
        guard !busy else { return }
        let secret = passphrase.stringValue
        guard secret.count >= 12 else {
            status.stringValue = "Unlock the portfolio first."
            return
        }
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.commaSeparatedText, .plainText]
        panel.allowsMultipleSelection = false
        guard panel.runModal() == .OK, let url = panel.url else { return }
        setBusy(true)
        status.stringValue = "Previewing CSV locally…"
        DispatchQueue.global(qos: .userInitiated).async {
            let accessed = url.startAccessingSecurityScopedResource()
            defer { if accessed { url.stopAccessingSecurityScopedResource() } }
            let fileSize = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size]) as? NSNumber
            let csv = fileSize != nil && fileSize!.intValue <= 1_500_000
                ? try? String(contentsOf: url, encoding: .utf8) : nil
            let preview = csv.flatMap { try? LocalRunner.run(["command": "preview-csv", "csv": $0, "passphrase": secret]) }
            let snapshot = preview.flatMap { try? JSONDecoder().decode(Snapshot.self, from: $0) }
            DispatchQueue.main.async {
                self.setBusy(false)
                guard let snapshot, snapshot.schemaVersion == 1 else {
                    self.status.stringValue = "CSV preview failed. Check format and values."
                    return
                }
                let confirmation = NSAlert()
                confirmation.messageText = "Import \(snapshot.positions.count) positions?"
                confirmation.informativeText = "This replaces your local portfolio after validation."
                confirmation.addButton(withTitle: "Import")
                confirmation.addButton(withTitle: "Cancel")
                if confirmation.runModal() == .alertFirstButtonReturn, let csv {
                    self.execute(["command": "import-csv", "csv": csv])
                } else { self.status.stringValue = "Import cancelled." }
            }
        }
    }
}

@main struct NSEPortfolioApp {
    @MainActor static func main() {
        let app = NSApplication.shared
        let controller = PortfolioController()
        app.delegate = controller
        app.run()
    }
}
