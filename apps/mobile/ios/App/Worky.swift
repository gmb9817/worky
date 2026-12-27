import UIKit
import WebKit
import UserNotifications

@main
final class WorkyApp: UIResponder, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        ProgressMonitor.shared.register()
        return true
    }

    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: nil, sessionRole: session.role)
        configuration.delegateClass = WorkyScene.self
        return configuration
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter,
                                            willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .sound]
    }
}

final class WorkyScene: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.rootViewController = WorkyController()
        self.window = window
        window.makeKeyAndVisible()
    }

    func sceneDidEnterBackground(_ scene: UIScene) {
        ProgressMonitor.shared.schedule()
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        (window?.rootViewController as? WorkyController)?.resume()
    }
}

@MainActor
private final class MessageBridge: NSObject, WKScriptMessageHandlerWithReply {
    weak var owner: WorkyController?

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard let owner, message.frameInfo.isMainFrame, message.webView === owner.browser,
              owner.isHome(message.webView?.url), let request = message.body as? [String: Any] else {
            replyHandler(nil, "등록되지 않은 화면입니다.")
            return
        }
        Task { @MainActor in
            do {
                let result = try await owner.handle(request)
                replyHandler(result, nil)
            } catch {
                replyHandler(["error": error.localizedDescription], nil)
            }
        }
    }
}

final class WorkyController: UIViewController, WKNavigationDelegate, WKUIDelegate, UIGestureRecognizerDelegate {
    private let home = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "ios-web")
    private(set) var browser: WKWebView!
    private lazy var media = InputController(parent: self)
    private var light = false

    override var preferredStatusBarStyle: UIStatusBarStyle { light ? .darkContent : .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.063, green: 0.071, blue: 0.082, alpha: 1)
        let config = WKWebViewConfiguration()
        let bridge = MessageBridge()
        bridge.owner = self
        config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "worky")
        browser = WKWebView(frame: .zero, configuration: config)
        browser.navigationDelegate = self
        browser.uiDelegate = self
        browser.translatesAutoresizingMaskIntoConstraints = false
        browser.isOpaque = false
        browser.backgroundColor = .clear
        browser.scrollView.contentInsetAdjustmentBehavior = .never
        browser.scrollView.isScrollEnabled = false
        view.addSubview(browser)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            browser.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            browser.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
            browser.topAnchor.constraint(equalTo: safe.topAnchor),
            browser.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor)
        ])
        let edge = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(goBack(_:)))
        edge.edges = .left
        edge.delegate = self
        view.addGestureRecognizer(edge)
        load()
    }

    private func load() {
        guard let home else {
            let label = UILabel(frame: view.bounds)
            label.textColor = .white
            label.textAlignment = .center
            label.text = "Worky 화면 리소스를 다시 빌드하세요."
            view.addSubview(label)
            return
        }
        configurePairing()
        browser.loadFileURL(home, allowingReadAccessTo: home.deletingLastPathComponent())
    }

    private func configurePairing() {
        let scripts = browser.configuration.userContentController
        scripts.removeAllUserScripts()
        scripts.addUserScript(WKUserScript(
            source: "window.workyPaired = \(Desktop.shared.connected);",
            injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }

    func isHome(_ url: URL?) -> Bool {
        guard let url, let home, url.isFileURL else { return false }
        return url.standardizedFileURL.path == home.standardizedFileURL.path
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.targetFrame?.isMainFrame == true && isHome(action.request.url) ? .allow : .cancel)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { load() }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard isHome(webView.url), frame.isMainFrame, presentedViewController == nil else {
            completionHandler(false)
            return
        }
        let dialog = UIAlertController(title: "Worky", message: message, preferredStyle: .alert)
        dialog.addAction(UIAlertAction(title: "취소", style: .cancel) { _ in completionHandler(false) })
        dialog.addAction(UIAlertAction(title: "허용", style: .default) { _ in completionHandler(true) })
        present(dialog, animated: true)
    }

    func resume() {
        guard isViewLoaded, isHome(browser.url) else { return }
        browser.evaluateJavaScript("window.workyResume?.()")
    }

    @objc private func goBack(_ gesture: UIScreenEdgePanGestureRecognizer) {
        guard gesture.state == .ended, gesture.translation(in: view).x > 68 else { return }
        browser.evaluateJavaScript("window.workyBack?.()")
    }

    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer,
                           shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer) -> Bool { true }

    func handle(_ input: [String: Any]) async throws -> [String: Any] {
        let pc = Desktop.shared
        switch input["action"] as? String {
        case "theme":
            let value = input["value"] as? String
            light = value == "light"
            overrideUserInterfaceStyle = light ? .light : .dark
            let colors = ["light": 0xfafafb, "neutral": 0x101010, "charcoal": 0x211c19]
            let rgb = colors[value ?? ""] ?? 0x101215
            view.backgroundColor = UIColor(red: CGFloat(rgb >> 16) / 255,
                green: CGFloat((rgb >> 8) & 255) / 255, blue: CGFloat(rgb & 255) / 255, alpha: 1)
            setNeedsStatusBarAppearanceUpdate()
            return [:]
        case "pair":
            guard let code = input["code"] as? String, let address = input["address"] as? String else {
                throw WorkyError.invalid
            }
            let path = try await pc.pair(address: address, code: code)
            configurePairing()
            return ["route": path]
        case "request":
            guard let body = input["body"] as? String else { throw WorkyError.invalid }
            let reply = try await pc.request(body)
            if reply.status == 401 { configurePairing() }
            return ["status": reply.status, "route": reply.path, "body": String(decoding: reply.data, as: UTF8.self)]
        case "clear":
            try pc.clear()
            configurePairing()
            return [:]
        case "scan", "photo", "dictate":
            guard let action = input["action"] as? String else { throw WorkyError.invalid }
            return try await media.capture(action)
        case "alerts":
            let granted = try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])
            return ["allowed": granted]
        case "report":
            guard pc.connected, let running = input["running"] as? Int,
                  let waiting = input["waiting"] as? Int, let enabled = input["enabled"] as? Bool else {
                throw WorkyError.invalid
            }
            ProgressMonitor.shared.update(running: running, waiting: waiting, enabled: enabled)
            return [:]
        default: throw WorkyError.invalid
        }
    }
}
