import Combine
import Foundation
import SwiftUI
import UIKit
import Capacitor

/// The colours around the web view. The page sets them with every change of look
/// or light; they are kept, so that the next start begins with them.
final class AtelierSystemBars: ObservableObject {
    static let shared = AtelierSystemBars()

    @Published private(set) var isDark: Bool
    @Published private(set) var status: UIColor
    @Published private(set) var navigation: UIColor

    private init() {
        let kept = UserDefaults.standard
        isDark = kept.bool(forKey: "atelier_is_dark")
        status = Self.color(kept.string(forKey: "atelier_status_color")) ?? Self.color("#F4F1EA")!
        navigation = Self.color(kept.string(forKey: "atelier_nav_color")) ?? Self.color("#FBF9F4")!
    }

    /// Call on the main thread. False when a colour is not #RRGGBB.
    func update(isDark: Bool, status: String, navigation: String) -> Bool {
        guard let statusColor = Self.color(status), let navigationColor = Self.color(navigation) else {
            return false
        }
        self.isDark = isDark
        self.status = statusColor
        self.navigation = navigationColor
        let kept = UserDefaults.standard
        kept.set(isDark, forKey: "atelier_is_dark")
        kept.set(status, forKey: "atelier_status_color")
        kept.set(navigation, forKey: "atelier_nav_color")
        return true
    }

    private static func color(_ hex: String?) -> UIColor? {
        guard let hex = hex, hex.count == 7, hex.hasPrefix("#"),
              let value = UInt32(hex.dropFirst(), radix: 16) else { return nil }
        return UIColor(
            red: CGFloat((value >> 16) & 0xFF) / 255.0,
            green: CGFloat((value >> 8) & 0xFF) / 255.0,
            blue: CGFloat(value & 0xFF) / 255.0,
            alpha: 1.0
        )
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        AtelierBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

final class AtelierBridgeViewController: CAPBridgeViewController {
    private var watching: AnyCancellable?

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(AtelierHttpPlugin())
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        webView?.isOpaque = false
        watching = AtelierSystemBars.shared.$status.sink { [weak self] surface in
            self?.view.backgroundColor = surface
            self?.webView?.backgroundColor = surface
            self?.webView?.scrollView.backgroundColor = surface
        }
    }
}

private final class AtelierStreamSession: NSObject, URLSessionDataDelegate {
    let streamId: String
    private weak var plugin: AtelierHttpPlugin?
    private var call: CAPPluginCall?
    private let onFinished: (String) -> Void
    private var session: URLSession?
    private var task: URLSessionDataTask?

    private var statusCode: Int = 200
    private var isErrorStatus: Bool = false
    private var hasResolvedCall: Bool = false
    private var aborted: Bool = false
    private var errorBuffer = Data()
    private var pendingUtf8 = Data()

    init(
        streamId: String,
        plugin: AtelierHttpPlugin,
        call: CAPPluginCall,
        onFinished: @escaping (String) -> Void
    ) {
        self.streamId = streamId
        self.plugin = plugin
        self.call = call
        self.onFinished = onFinished
        super.init()
    }

    func start(request: URLRequest) {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 120
        config.timeoutIntervalForResource = 600
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        let createdSession = URLSession(configuration: config, delegate: self, delegateQueue: nil)
        self.session = createdSession
        let createdTask = createdSession.dataTask(with: request)
        self.task = createdTask
        createdTask.resume()
    }

    func cancel() {
        aborted = true
        task?.cancel()
        session?.invalidateAndCancel()
        if !hasResolvedCall, let c = call {
            hasResolvedCall = true
            c.resolve(["status": 200])
        }
        call = nil
    }

    private func decodeValidUtf8Prefix(flushAll: Bool) -> String {
        if pendingUtf8.isEmpty { return "" }
        if flushAll {
            let text = String(decoding: pendingUtf8, as: UTF8.self)
            pendingUtf8.removeAll(keepingCapacity: false)
            return text
        }

        // Keep up to 3 trailing bytes if they form an incomplete multi-byte UTF-8 character
        let count = pendingUtf8.count
        var splitIndex = count
        let maxTail = min(3, count)
        for back in 1...maxTail {
            let byte = pendingUtf8[count - back]
            if (byte & 0x80) == 0 {
                // ASCII byte: complete
                break
            } else if (byte & 0xC0) == 0xC0 {
                // Start of multi-byte sequence
                let expectedLen: Int
                if (byte & 0xE0) == 0xC0 {
                    expectedLen = 2
                } else if (byte & 0xF0) == 0xE0 {
                    expectedLen = 3
                } else if (byte & 0xF8) == 0xF0 {
                    expectedLen = 4
                } else {
                    expectedLen = 1
                }
                if back < expectedLen {
                    splitIndex = count - back
                }
                break
            }
        }

        if splitIndex == 0 {
            return ""
        }
        let completeSlice = pendingUtf8.prefix(splitIndex)
        let text = String(decoding: completeSlice, as: UTF8.self)
        pendingUtf8 = Data(pendingUtf8.suffix(from: splitIndex))
        return text
    }

    func urlSession(
        _ session: URLSession,
        dataTask: URLSessionDataTask,
        didReceive response: URLResponse,
        completionHandler: @escaping (URLSession.ResponseDisposition) -> Void
    ) {
        if let http = response as? HTTPURLResponse {
            statusCode = http.statusCode
        }
        if statusCode >= 400 {
            isErrorStatus = true
        } else if !hasResolvedCall, let c = call {
            hasResolvedCall = true
            c.resolve(["status": statusCode])
            call = nil
        }
        completionHandler(.allow)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        if aborted { return }
        if isErrorStatus {
            errorBuffer.append(data)
            return
        }
        pendingUtf8.append(data)
        let chunk = decodeValidUtf8Prefix(flushAll: false)
        if !chunk.isEmpty {
            plugin?.notifyListeners("streamChunk", data: [
                "streamId": streamId,
                "chunk": chunk
            ])
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        session.finishTasksAndInvalidate()
        onFinished(streamId)

        if aborted {
            if !hasResolvedCall, let c = call {
                hasResolvedCall = true
                c.resolve(["status": 200])
                call = nil
            }
            return
        }

        if isErrorStatus {
            let errBody = String(decoding: errorBuffer, as: UTF8.self)
            if !hasResolvedCall, let c = call {
                hasResolvedCall = true
                c.resolve([
                    "status": statusCode,
                    "errorBody": errBody
                ])
                call = nil
            }
            plugin?.notifyListeners("streamEnd", data: [
                "streamId": streamId,
                "error": "HTTP \(statusCode): \(errBody)"
            ])
            return
        }

        if let err = error {
            let msg = err.localizedDescription
            if !hasResolvedCall, let c = call {
                hasResolvedCall = true
                c.resolve([
                    "status": 0,
                    "errorBody": msg
                ])
                call = nil
            }
            plugin?.notifyListeners("streamEnd", data: [
                "streamId": streamId,
                "error": msg
            ])
            return
        }

        let tail = decodeValidUtf8Prefix(flushAll: true)
        if !tail.isEmpty {
            plugin?.notifyListeners("streamChunk", data: [
                "streamId": streamId,
                "chunk": tail
            ])
        }
        if !hasResolvedCall, let c = call {
            hasResolvedCall = true
            c.resolve(["status": statusCode])
            call = nil
        }
        plugin?.notifyListeners("streamEnd", data: [
            "streamId": streamId
        ])
    }
}

@objc(AtelierHttpPlugin)
public class AtelierHttpPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AtelierHttpPlugin"
    public let jsName = "AtelierHttp"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "requestText", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestBase64", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startStream", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "abortStream", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setSystemBars", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "exitApp", returnType: CAPPluginReturnPromise)
    ]

    private let streamLock = NSLock()
    private var activeStreams: [String: AtelierStreamSession] = [:]

    private func applyHeaders(_ headersObj: JSObject?, to request: inout URLRequest) {
        guard let headers = headersObj else { return }
        for (key, rawVal) in headers {
            let lower = key.lowercased()
            if lower == "host" || lower == "content-length" || lower == "connection" {
                continue
            }
            if let val = rawVal as? String {
                let clean = val
                    .replacingOccurrences(of: "\r", with: "")
                    .replacingOccurrences(of: "\n", with: "")
                    .trimmingCharacters(in: .whitespacesAndNewlines)
                request.setValue(clean, forHTTPHeaderField: key)
            }
        }
    }

    @objc func requestText(_ call: CAPPluginCall) {
        guard let urlStr = call.getString("url"), let url = URL(string: urlStr) else {
            call.reject("Missing or invalid url")
            return
        }
        let method = call.getString("method") ?? "GET"
        let headers = call.getObject("headers")
        let bodyStr = call.getString("body")
        let timeout = Double(call.getInt("timeoutMs") ?? 30_000) / 1000.0

        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout)
        req.httpMethod = method
        applyHeaders(headers, to: &req)
        if let body = bodyStr, ["POST", "PUT", "PATCH"].contains(method.uppercased()) {
            req.httpBody = body.data(using: .utf8)
        }

        URLSession.shared.dataTask(with: req) { data, response, error in
            if let error = error {
                call.reject("Native HTTP error: \(error.localizedDescription)")
                return
            }
            let http = response as? HTTPURLResponse
            let status = http?.statusCode ?? 200
            let contentType = http?.value(forHTTPHeaderField: "Content-Type") ?? "text/plain"
            let body = data.map { String(decoding: $0, as: UTF8.self) } ?? ""
            call.resolve([
                "status": status,
                "body": body,
                "contentType": contentType
            ])
        }.resume()
    }

    @objc func requestBase64(_ call: CAPPluginCall) {
        guard let urlStr = call.getString("url"), let url = URL(string: urlStr) else {
            call.reject("Missing or invalid url")
            return
        }
        let headers = call.getObject("headers")
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
        req.httpMethod = "GET"
        req.setValue("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15", forHTTPHeaderField: "User-Agent")
        applyHeaders(headers, to: &req)

        URLSession.shared.dataTask(with: req) { data, response, error in
            if let error = error {
                call.reject("Native binary fetch error: \(error.localizedDescription)")
                return
            }
            let http = response as? HTTPURLResponse
            let status = http?.statusCode ?? 200
            let contentType = http?.value(forHTTPHeaderField: "Content-Type") ?? "application/octet-stream"
            let b64 = (data ?? Data()).base64EncodedString()
            call.resolve([
                "status": status,
                "base64": b64,
                "contentType": contentType
            ])
        }.resume()
    }

    @objc func startStream(_ call: CAPPluginCall) {
        guard let streamId = call.getString("streamId"),
              let urlStr = call.getString("url"),
              let url = URL(string: urlStr) else {
            call.reject("Missing streamId or valid url")
            return
        }
        let bodyStr = call.getString("body") ?? "{}"
        let headers = call.getObject("headers")

        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 120)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        req.setValue("identity", forHTTPHeaderField: "Accept-Encoding")
        req.setValue("no-cache", forHTTPHeaderField: "Cache-Control")
        applyHeaders(headers, to: &req)
        req.httpBody = bodyStr.data(using: .utf8)

        let streamSession = AtelierStreamSession(streamId: streamId, plugin: self, call: call) { [weak self] finishedId in
            self?.streamLock.lock()
            self?.activeStreams.removeValue(forKey: finishedId)
            self?.streamLock.unlock()
        }

        streamLock.lock()
        let existing = activeStreams[streamId]
        activeStreams[streamId] = streamSession
        streamLock.unlock()
        existing?.cancel()

        streamSession.start(request: req)
    }

    @objc func abortStream(_ call: CAPPluginCall) {
        if let streamId = call.getString("streamId") {
            streamLock.lock()
            let existing = activeStreams.removeValue(forKey: streamId)
            streamLock.unlock()
            existing?.cancel()
        }
        call.resolve()
    }

    @objc func saveFile(_ call: CAPPluginCall) {
        guard let rawName = call.getString("filename"),
              !rawName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              let base64 = call.getString("base64"),
              let data = Data(base64Encoded: base64, options: .ignoreUnknownCharacters) else {
            call.reject("Missing filename or valid base64 data")
            return
        }

        let invalidChars = CharacterSet(charactersIn: "\\/:*?\"<>|\r\n")
        var safeName = rawName
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .components(separatedBy: invalidChars)
            .joined(separator: "_")
        if safeName.isEmpty {
            safeName = "atelier_export.bin"
        }

        do {
            let docsUrl = try FileManager.default.url(
                for: .documentDirectory,
                in: .userDomainMask,
                appropriateFor: nil,
                create: true
            )
            let exportDir = docsUrl.appendingPathComponent("AtelierTavern", isDirectory: true)
            try FileManager.default.createDirectory(at: exportDir, withIntermediateDirectories: true)
            let outUrl = exportDir.appendingPathComponent(safeName)
            try data.write(to: outUrl, options: .atomic)

            call.resolve([
                "savedPath": "文件/Atelier Tavern/AtelierTavern/\(safeName)",
                "uri": outUrl.absoluteString,
                "bytes": data.count
            ])
        } catch {
            call.reject("保存文件失败: \(error.localizedDescription)")
        }
    }

    @objc func setSystemBars(_ call: CAPPluginCall) {
        let isDark = call.getBool("isDark") ?? false
        let status = call.getString("statusColor") ?? ""
        let navigation = call.getString("navigationColor") ?? ""
        DispatchQueue.main.async {
            if AtelierSystemBars.shared.update(isDark: isDark, status: status, navigation: navigation) {
                call.resolve()
            } else {
                call.reject("Expected colours as #RRGGBB")
            }
        }
    }

    @objc func exitApp(_ call: CAPPluginCall) {
        call.resolve()
    }
}
