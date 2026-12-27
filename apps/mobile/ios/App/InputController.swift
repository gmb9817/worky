import AVFoundation
import ImageIO
import PhotosUI
import Speech
import UIKit
import Vision
import VisionKit

@MainActor
final class InputController: NSObject, PHPickerViewControllerDelegate, DataScannerViewControllerDelegate, UIAdaptivePresentationControllerDelegate {
    private weak var parent: UIViewController?
    private var pending: CheckedContinuation<[String: Any], Error>?
    private weak var sheet: UIViewController?

    init(parent: UIViewController) {
        self.parent = parent
    }

    func capture(_ action: String) async throws -> [String: Any] {
        guard pending == nil, parent?.presentedViewController == nil else { throw WorkyError.busy }
        switch action {
        case "scan":
            guard DataScannerViewController.isSupported,
                  await AVCaptureDevice.requestAccess(for: .video),
                  DataScannerViewController.isAvailable else {
                throw InputError.camera
            }
        case "dictate":
            let authorization = await withCheckedContinuation { continuation in
                SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0) }
            }
            guard authorization == .authorized,
                  await AVAudioApplication.requestRecordPermission() else { throw InputError.voice }
        default: break
        }
        guard let parent, parent.view.window != nil, pending == nil,
              parent.presentedViewController == nil else { throw WorkyError.busy }
        return try await withCheckedThrowingContinuation { continuation in
            pending = continuation
            let view: UIViewController
            switch action {
            case "scan":
                let scanner = DataScannerViewController(
                    recognizedDataTypes: [.barcode(symbologies: [.qr])],
                    qualityLevel: .balanced, recognizesMultipleItems: true,
                    isHighFrameRateTrackingEnabled: false, isPinchToZoomEnabled: true,
                    isGuidanceEnabled: true, isHighlightingEnabled: true)
                scanner.delegate = self
                scanner.title = "PC의 Worky QR 코드 스캔"
                scanner.navigationItem.leftBarButtonItem = UIBarButtonItem(
                    systemItem: .cancel, primaryAction: UIAction { [weak self] _ in self?.finish() })
                view = UINavigationController(rootViewController: scanner)
            case "photo":
                var config = PHPickerConfiguration()
                config.selectionLimit = 1
                config.filter = .images
                let picker = PHPickerViewController(configuration: config)
                picker.delegate = self
                view = picker
            default:
                let speech = Dictation()
                speech.done = { [weak self] result in self?.finish(result) }
                view = speech
            }
            sheet = view
            view.presentationController?.delegate = self
            parent.present(view, animated: true) { [weak self] in
                if let scanner = (view as? UINavigationController)?.topViewController as? DataScannerViewController {
                    do { try scanner.startScanning() } catch { self?.finish(.failure(InputError.camera)) }
                }
            }
        }
    }

    private func finish(_ result: Result<[String: Any], Error> = .success([:])) {
        guard let continuation = pending else { return }
        pending = nil
        if let scanner = (sheet as? UINavigationController)?.topViewController as? DataScannerViewController {
            scanner.stopScanning()
        }
        sheet?.dismiss(animated: true)
        sheet = nil
        continuation.resume(with: result)
    }

    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        finish()
    }

    func dataScanner(_ dataScanner: DataScannerViewController, didAdd addedItems: [RecognizedItem],
                     allItems: [RecognizedItem]) {
        for item in addedItems {
            if case .barcode(let barcode) = item, let link = barcode.payloadStringValue,
               link.hasPrefix("worky://pair#"), link.utf8.count <= 2048 {
                finish(.success(["link": link]))
                return
            }
        }
    }

    func dataScanner(_ dataScanner: DataScannerViewController,
                     becameUnavailableWithError error: DataScannerViewController.ScanningUnavailable) {
        finish(.failure(InputError.camera))
    }

    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        guard let provider = results.first?.itemProvider else { finish(); return }
        picker.isModalInPresentation = true
        provider.loadFileRepresentation(forTypeIdentifier: "public.image") { [weak self] url, _ in
            guard let url, let data = Self.thumbnail(url) else {
                Task { @MainActor in self?.finish(.failure(InputError.photo)) }
                return
            }
            Task { @MainActor in self?.finish(.success(["jpeg": data.base64EncodedString()])) }
        }
    }

    private nonisolated static func thumbnail(_ url: URL) -> Data? {
        guard let size = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize,
              size <= 20_000_000, let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 1600
        ]
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
              let jpeg = UIImage(cgImage: image).jpegData(compressionQuality: 0.83),
              jpeg.count <= 4_500_000 else { return nil }
        return jpeg
    }
}

enum InputError: String, LocalizedError {
    case camera = "카메라를 사용할 수 없어요. 설정에서 권한을 허용하거나 연결 링크를 붙여넣으세요."
    case voice = "마이크와 음성 인식 권한 또는 한국어 받아쓰기 설정을 확인하세요."
    case photo = "20 MB 이하의 사진을 선택하세요."
    var errorDescription: String? { rawValue }
}

final class Dictation: UIViewController {
    var done: ((Result<[String: Any], Error>) -> Void)?
    private let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "ko-KR"))
    private let engine = AVAudioEngine()
    private let request = SFSpeechAudioBufferRecognitionRequest()
    private var task: SFSpeechRecognitionTask?
    private let transcript = UITextView()
    private var hasTap = false
    private let use = UIButton(type: .system)

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        let cancel = UIButton(type: .system)
        cancel.setTitle("취소", for: .normal)
        cancel.addAction(UIAction { [weak self] _ in self?.complete(.success([:])) }, for: .touchUpInside)
        use.setTitle("초안에 넣기", for: .normal)
        use.isEnabled = false
        use.addAction(UIAction { [weak self] _ in
            guard let self else { return }
            self.complete(.success(["text": self.transcript.text ?? ""]))
        }, for: .touchUpInside)
        let bar = UIStackView(arrangedSubviews: [cancel, UIView(), use])
        let title = UILabel()
        title.text = "말씀해 주세요"
        title.font = .preferredFont(forTextStyle: .title2)
        transcript.font = .preferredFont(forTextStyle: .body)
        transcript.isEditable = false
        let stack = UIStackView(arrangedSubviews: [bar, title, transcript])
        stack.axis = .vertical
        stack.spacing = 14
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 22),
            stack.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -22),
            stack.topAnchor.constraint(equalTo: safe.topAnchor, constant: 14),
            stack.bottomAnchor.constraint(equalTo: safe.bottomAnchor, constant: -14)
        ])
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        do {
            guard let recognizer, recognizer.isAvailable else { throw InputError.voice }
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.record, mode: .measurement)
            try session.setActive(true)
            request.shouldReportPartialResults = true
            request.requiresOnDeviceRecognition = recognizer.supportsOnDeviceRecognition
            let input = engine.inputNode
            let format = input.outputFormat(forBus: 0)
            guard format.channelCount > 0, format.sampleRate > 0 else { throw InputError.voice }
            input.installTap(onBus: 0, bufferSize: 1024, format: format) { [request] buffer, _ in
                request.append(buffer)
            }
            hasTap = true
            try engine.start()
            task = recognizer.recognitionTask(with: request) { [weak self] result, error in
                DispatchQueue.main.async {
                    guard let self, self.hasTap else { return }
                    if let result {
                        self.transcript.text = result.bestTranscription.formattedString
                        self.use.isEnabled = !self.transcript.text.isEmpty
                    }
                    if result?.isFinal == true || error != nil {
                        self.stop()
                        if !self.use.isEnabled { self.complete(.failure(InputError.voice)) }
                    }
                }
            }
            NotificationCenter.default.addObserver(self, selector: #selector(interrupt),
                name: UIApplication.didEnterBackgroundNotification, object: nil)
        } catch { complete(.failure(InputError.voice)) }
    }

    @objc private func interrupt() { complete(.success([:])) }

    private func stop() {
        NotificationCenter.default.removeObserver(self)
        if hasTap {
            hasTap = false
            engine.stop()
            engine.inputNode.removeTap(onBus: 0)
            request.endAudio()
        }
        task?.cancel()
        task = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private func complete(_ result: Result<[String: Any], Error>) {
        stop()
        done?(result)
        done = nil
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        stop()
    }
}
