import AVFoundation
import SwiftUI
import UIKit

/// AVFoundation work stays off the main actor; UI state is published on the main actor.
@MainActor
final class SnapCameraController: ObservableObject
{
    let session: AVCaptureSession

    @Published private(set) var ready = false
    @Published private(set) var normalizedZoom: CGFloat = 0

    private let worker: SnapCameraWorker

    init()
    {
        let session = AVCaptureSession()
        self.session = session
        worker = SnapCameraWorker(session: session)
        worker.onReady = { [weak self] running in
            DispatchQueue.main.async {
                self?.ready = running
            }
        }
    }

    /// Simulator has no camera; a missing back wide-angle is the same UX.
    static var hardwareAvailable: Bool
    {
        #if targetEnvironment(simulator)
        return false
        #else
        return AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back) != nil
        #endif
    }

    func start()
    {
        guard Self.hardwareAvailable else {
            return
        }
        worker.start()
    }

    func stop()
    {
        worker.stop()
        ready = false
    }

    func setTorch(on: Bool)
    {
        worker.setTorch(on: on)
    }

    func setNormalizedZoom(_ value: CGFloat)
    {
        let clamped = (max(0, min(1, value)) * 100).rounded() / 100
        normalizedZoom = clamped
        worker.setNormalizedZoom(clamped)
    }

    func resetZoom()
    {
        setNormalizedZoom(0)
    }

    /// Tap focus, already in the sensor's 0-1 space (see CameraPreviewView).
    func focus(devicePoint: CGPoint)
    {
        worker.focus(at: devicePoint)
    }

    func pinchChanged(distance: CGFloat, began: Bool)
    {
        worker.pinchChanged(distance: distance, began: began) { [weak self] zoom in
            self?.normalizedZoom = zoom
        }
    }

    func pinchEnded()
    {
        worker.pinchEnded()
    }

    /// The photo's encoded bytes as captured, never re-encoded.
    func takePhoto() async throws -> Data
    {
        try await worker.takePhoto()
    }
}

enum SnapCameraError: Error
{
    case unreadable
    /// The session isn't running (interrupted by a call, Siri, Split View) or
    /// a capture is already in flight. capturePhoto would raise instead.
    case notReady
}

/// Session configuration, capture, focus, zoom and torch on one serial queue.
/// `device` and `pending` are only touched on `queue`; the pinch
/// baseline (`pinchStart`, `baseZoom`) only on the main thread.
final class SnapCameraWorker: NSObject, AVCapturePhotoCaptureDelegate
{
    let session: AVCaptureSession
    private let queue = DispatchQueue(label: "nomnom.snap.camera")
    private let photoOutput = AVCapturePhotoOutput()
    private var device: AVCaptureDevice?
    private var pinchStart: (distance: CGFloat, zoom: CGFloat)?
    private var baseZoom: CGFloat = 0
    /// The capture in flight, keyed by its settings' uniqueID so a late
    /// callback from an earlier capture can't answer a newer one.
    private var pending: (id: Int64, cont: CheckedContinuation<Data, Error>)?
    private var observers: [NSObjectProtocol] = []

    var onReady: ((Bool) -> Void)?

    init(session: AVCaptureSession)
    {
        self.session = session
        super.init()
        // A call, Siri or Split View pauses the session: the shutter goes
        // off until it comes back.
        let center = NotificationCenter.default
        let names: [Notification.Name] = [
            AVCaptureSession.wasInterruptedNotification,
            AVCaptureSession.interruptionEndedNotification,
            AVCaptureSession.didStartRunningNotification,
            AVCaptureSession.didStopRunningNotification,
            AVCaptureSession.runtimeErrorNotification,
        ]
        observers = names.map { name in
            center.addObserver(forName: name, object: session, queue: nil) { [weak self] note in
                guard let self else {
                    return
                }
                let interrupted = note.name == AVCaptureSession.wasInterruptedNotification
                queue.async {
                    self.onReady?(!interrupted && self.session.isRunning && !self.session.isInterrupted)
                }
            }
        }
    }

    deinit
    {
        observers.forEach(NotificationCenter.default.removeObserver)
    }

    func start()
    {
        queue.async { [self] in
            configureIfNeeded()
            if !session.isRunning {
                session.startRunning()
            }
            onReady?(session.isRunning && !session.isInterrupted)
        }
    }

    func stop()
    {
        queue.async { [self] in
            if session.isRunning {
                session.stopRunning()
            }
            onReady?(false)
        }
    }

    // Queued behind configuration, so a tap right after opening still lands.

    func setTorch(on: Bool)
    {
        queue.async { [self] in
            if let device {
                applyTorch(on: on, to: device)
            }
        }
    }

    func setNormalizedZoom(_ value: CGFloat)
    {
        baseZoom = value
        queue.async { [self] in
            if let device {
                applyZoom(normalized: value, to: device)
            }
        }
    }

    func focus(at point: CGPoint)
    {
        queue.async { [self] in
            if let device {
                applyFocus(at: point, on: device)
            }
        }
    }

    func pinchChanged(distance: CGFloat, began: Bool, onZoom: @escaping (CGFloat) -> Void)
    {
        if began {
            pinchStart = (distance, baseZoom)
            return
        }
        guard let pinchStart, pinchStart.distance > 0 else {
            return
        }
        let delta = (distance - pinchStart.distance) / SnapCameraGesture.pinchPixelsPerFullZoom
        let next = (max(0, min(1, pinchStart.zoom + delta)) * 100).rounded() / 100
        baseZoom = next
        onZoom(next)
        queue.async { [self] in
            if let device {
                applyZoom(normalized: next, to: device)
            }
        }
    }

    func pinchEnded()
    {
        pinchStart = nil
    }

    func takePhoto() async throws -> Data
    {
        try await withCheckedThrowingContinuation { cont in
            queue.async { [self] in
                // capturePhoto raises (and crashes) without an active video
                // connection, e.g. mid-interruption or right after stop().
                guard pending == nil,
                      session.isRunning, !session.isInterrupted,
                      let connection = photoOutput.connection(with: .video),
                      connection.isEnabled, connection.isActive
                else {
                    cont.resume(throwing: SnapCameraError.notReady)
                    return
                }
                let settings = AVCapturePhotoSettings()
                pending = (settings.uniqueID, cont)
                settings.flashMode = .off
                // No shutter sound, like the Expo app, where the region allows it.
                if #available(iOS 18.0, *), photoOutput.isShutterSoundSuppressionSupported {
                    settings.isShutterSoundSuppressionEnabled = true
                }
                photoOutput.capturePhoto(with: settings, delegate: self)
            }
        }
    }

    private func configureIfNeeded()
    {
        guard session.inputs.isEmpty else {
            return
        }
        session.beginConfiguration()
        session.sessionPreset = .photo
        defer { session.commitConfiguration() }

        guard let cam = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
              let input = try? AVCaptureDeviceInput(device: cam),
              session.canAddInput(input)
        else {
            return
        }
        session.addInput(input)
        device = cam

        if session.canAddOutput(photoOutput) {
            session.addOutput(photoOutput)
            photoOutput.maxPhotoQualityPrioritization = .balanced
        }
    }

    private func applyTorch(on: Bool, to device: AVCaptureDevice)
    {
        guard device.hasTorch else {
            return
        }
        do {
            try device.lockForConfiguration()
            device.torchMode = on ? .on : .off
            device.unlockForConfiguration()
        } catch {
        }
    }

    private func applyZoom(normalized: CGFloat, to device: AVCaptureDevice)
    {
        let maxFactor = min(device.activeFormat.videoMaxZoomFactor, 8)
        let factor = 1 + normalized * (maxFactor - 1)
        do {
            try device.lockForConfiguration()
            device.videoZoomFactor = max(1, min(factor, maxFactor))
            device.unlockForConfiguration()
        } catch {
        }
    }

    /// Same as the patched expo-camera `focusAt`: focus locks on the point,
    /// exposure keeps metering there, and neither resets until the next tap.
    private func applyFocus(at point: CGPoint, on device: AVCaptureDevice)
    {
        do {
            try device.lockForConfiguration()
            defer { device.unlockForConfiguration() }
            if device.isFocusPointOfInterestSupported, device.isFocusModeSupported(.autoFocus) {
                device.focusPointOfInterest = point
                device.focusMode = .autoFocus
            }
            if device.isExposurePointOfInterestSupported, device.isExposureModeSupported(.continuousAutoExposure) {
                device.exposurePointOfInterest = point
                device.exposureMode = .continuousAutoExposure
            }
        } catch {
        }
    }

    func photoOutput(_ output: AVCapturePhotoOutput,
                     didFinishProcessingPhoto photo: AVCapturePhoto,
                     error: Error?)
    {
        let result: Result<Data, Error>
        if let error {
            result = .failure(error)
        } else if let data = photo.fileDataRepresentation() {
            result = .success(data)
        } else {
            result = .failure(SnapCameraError.unreadable)
        }
        finishCapture(photo.resolvedSettings.uniqueID, result)
    }

    /// Always the last callback. Resumes the caller if no photo came, e.g.
    /// the session stopped mid-capture, so it never waits forever.
    func photoOutput(_ output: AVCapturePhotoOutput,
                     didFinishCaptureFor resolvedSettings: AVCaptureResolvedPhotoSettings,
                     error: Error?)
    {
        finishCapture(resolvedSettings.uniqueID, .failure(error ?? SnapCameraError.unreadable))
    }

    /// Resumes once: the first result for this capture wins; later ones, or
    /// ones for another capture, find nothing to resume.
    private func finishCapture(_ id: Int64, _ result: Result<Data, Error>)
    {
        queue.async { [self] in
            guard let pending, pending.id == id else {
                return
            }
            self.pending = nil
            pending.cont.resume(with: result)
        }
    }
}

struct CameraPreview: UIViewRepresentable
{
    let session: AVCaptureSession
    /// View point (for the ring) and sensor point (for focus).
    var onTap: ((CGPoint, CGPoint) -> Void)?
    var onPinch: ((CGFloat, Bool) -> Void)?
    var onPinchEnd: (() -> Void)?

    func makeUIView(context: Context) -> CameraPreviewView
    {
        let view = CameraPreviewView()
        view.previewLayer.session = session
        view.previewLayer.videoGravity = .resizeAspectFill
        view.onTap = onTap
        view.onPinch = onPinch
        view.onPinchEnd = onPinchEnd
        return view
    }

    func updateUIView(_ uiView: CameraPreviewView, context: Context)
    {
        uiView.previewLayer.session = session
        uiView.onTap = onTap
        uiView.onPinch = onPinch
        uiView.onPinchEnd = onPinchEnd
    }
}

/// One finger taps to focus; two fingers pinch to zoom. A pinch never focuses.
enum SnapCameraGesture
{
    static let ringSize: CGFloat = 72
    static let pinchPixelsPerFullZoom: CGFloat = 320
}

final class CameraPreviewView: UIView
{
    override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }

    var previewLayer: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }

    /// View point (for the ring) and sensor point (for focus).
    var onTap: ((CGPoint, CGPoint) -> Void)?
    var onPinch: ((CGFloat, Bool) -> Void)?
    var onPinchEnd: (() -> Void)?

    override init(frame: CGRect)
    {
        super.init(frame: frame)
        isUserInteractionEnabled = true

        // Begins whenever a second finger lands, even mid-gesture, and always
        // ends, so every pinch starts from a fresh baseline.
        let pinch = UIPinchGestureRecognizer(target: self, action: #selector(didPinch(_:)))
        addGestureRecognizer(pinch)

        // One finger taps to focus; a two-finger touch fails the tap, so a pinch never focuses.
        let tap = UITapGestureRecognizer(target: self, action: #selector(didTap(_:)))
        addGestureRecognizer(tap)
    }

    /// Like RN's onPanResponderGrant: every new one-finger touch clears pinch state.
    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?)
    {
        super.touchesBegan(touches, with: event)
        if event?.allTouches?.count == 1 {
            pinchTouches = 0
            onPinchEnd?()
        }
    }

    @objc private func didTap(_ gr: UITapGestureRecognizer)
    {
        // The sensor is landscape and the preview is cropped to fill, so the
        // layer converts the tap; dividing by the view size would focus off to the side.
        let point = gr.location(in: self)
        onTap?(point, previewLayer.captureDevicePointConverted(fromLayerPoint: point))
    }

    @available(*, unavailable)
    required init?(coder: NSCoder)
    {
        fatalError("init(coder:) has not been implemented")
    }

    /// Finger count at the last pinch update: a finger lifted and put back
    /// re-baselines instead of jumping.
    private var pinchTouches = 0

    @objc private func didPinch(_ gr: UIPinchGestureRecognizer)
    {
        switch gr.state {
        case .began, .changed:
            let touches = gr.numberOfTouches
            defer { pinchTouches = touches }
            guard touches >= 2 else {
                return
            }
            let t0 = gr.location(ofTouch: 0, in: self)
            let t1 = gr.location(ofTouch: 1, in: self)
            let dist = hypot(t0.x - t1.x, t0.y - t1.y)
            onPinch?(dist, gr.state == .began || pinchTouches < 2)
        case .ended, .cancelled, .failed:
            pinchTouches = 0
            onPinchEnd?()
        default:
            break
        }
    }
}
