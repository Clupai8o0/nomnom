import AVFoundation
import PhotosUI
import SwiftUI
import UIKit

/// The camera, for a plate or a scale. One shutter, a gallery button for the
/// photo you already took, and (for the scale) a way to type the number.
/// Tap anywhere to focus there, pinch to zoom, and a light for dim tables.
/// Focus stays continuous until you tap.
struct SnapView: View
{
    @Environment(\.palette) private var p
    @Environment(Router.self) private var router

    let mode: SnapMode

    @StateObject private var camera = SnapCameraController()
    @State private var permission: AVAuthorizationStatus?
    @State private var busy = false
    @State private var alive = false
    /// A library photo is still loading (it can come down from iCloud).
    @State private var picking = false
    @State private var zoom: CGFloat = 0 // mirrors camera.normalizedZoom for UI chips
    @State private var torch = false
    @State private var ringPoint: CGPoint?
    @State private var ringVisible = false
    /// Each tap restarts the ring (in 140 ms, hold 900 ms, out 260 ms); an older tap must not hide a newer ring.
    @State private var ringTask: Task<Void, Never>?
    @State private var libraryItem: PhotosPickerItem?
    @State private var libraryOpen = false
    /// The preview blinks to black and back when the shot is taken.
    @State private var shutterBlink = false

    private var useCamera: Bool
    {
        permission == .authorized && SnapCameraController.hardwareAvailable
    }

    var body: some View {
        Group {
            if permission == nil {
                Color.black
            } else if useCamera {
                cameraChrome
            } else {
                SnapNoCamera(
                    mode: mode,
                    canAsk: permission == .notDetermined,
                    onAsk: { Task { await requestPermission() } }
                )
            }
        }
        .background(p.ground.ignoresSafeArea())
        .onAppear {
            alive = true
            if permission == nil {
                permission = AVCaptureDevice.authorizationStatus(for: .video)
            }
            if useCamera {
                camera.start()
            }
        }
        .onDisappear {
            alive = false
            router.holding = false
            ringTask?.cancel()
            torch = false
            camera.setTorch(on: false)
            camera.stop()
        }
        .onChange(of: busy) { _, saving in
            router.holding = saving
        }
        .onChange(of: camera.normalizedZoom) { _, value in
            zoom = value
        }
        .photosPicker(isPresented: $libraryOpen, selection: $libraryItem, matching: .images,
                      preferredItemEncoding: .current)
        .onChange(of: libraryItem) { _, item in
            guard let item else {
                return
            }
            Task { await pickFromLibrary(item) }
        }
    }

    private var cameraChrome: some View {
        GeometryReader { geo in
            ZStack {
                Color.black
                CameraPreview(
                    session: camera.session,
                    onTap: { point, devicePoint in
                        showFocusRing(at: point)
                        UISelectionFeedbackGenerator().selectionChanged()
                        camera.focus(devicePoint: devicePoint)
                    },
                    onPinch: { dist, began in
                        camera.pinchChanged(distance: dist, began: began)
                    },
                    onPinchEnd: {
                        camera.pinchEnded()
                    }
                )
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .ignoresSafeArea()
                .accessibilityIdentifier("focus-area")

                Color.black
                    .opacity(shutterBlink ? 1 : 0)
                    .ignoresSafeArea()
                    .allowsHitTesting(false)

                if let ringPoint {
                    focusRing(at: ringPoint)
                }

                if mode == .scale {
                    scaleGuide(width: geo.size.width)
                } else {
                    mealHint
                }

                topBar
                bottomBar
                if zoom > 0 {
                    zoomReset
                }
            }
            .frame(width: geo.size.width, height: geo.size.height)
        }
        .background(Color.black)
    }

    private func focusRing(at point: CGPoint) -> some View
    {
        RoundedRectangle(cornerRadius: 18, style: .continuous)
            .stroke(Color.white, lineWidth: 2)
            .frame(width: SnapCameraGesture.ringSize, height: SnapCameraGesture.ringSize)
            .scaleEffect(ringVisible ? 1 : 1.25)
            .opacity(ringVisible ? 1 : 0)
            .position(point)
            .allowsHitTesting(false)
    }

    private func scaleGuide(width: CGFloat) -> some View
    {
        VStack(spacing: space(4)) {
            RoundedRectangle(cornerRadius: Radius.card, style: .continuous)
                .stroke(Color.white.opacity(0.9), lineWidth: 3)
                .aspectRatio(1.7, contentMode: .fit)
                .frame(width: width * 0.78)
            T("Fit the display in the box", .label, color: .white)
                .padding(.horizontal, space(4))
                .padding(.vertical, space(2))
                .background(Color.black.opacity(0.38), in: RoundedRectangle(cornerRadius: Radius.tag, style: .continuous))
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .allowsHitTesting(false)
    }

    private var mealHint: some View
    {
        VStack {
            T("Get the whole plate in · tap to focus", .label, color: .white)
                .padding(.horizontal, space(4))
                .padding(.vertical, space(2))
                .background(Color.black.opacity(0.38), in: RoundedRectangle(cornerRadius: Radius.tag, style: .continuous))
                .padding(.top, safeTop + space(4))
            Spacer()
        }
        .allowsHitTesting(false)
    }

    private var topBar: some View
    {
        VStack {
            HStack {
                NIconButton(icon: .close, label: "Close", dark: true) {
                    if !busy {
                        router.back()
                    }
                }
                .accessibilityIdentifier("snap-close")
                Spacer()
                NIconButton(
                    icon: torch ? .flash : .flashOff,
                    label: torch ? "Light off" : "Light on",
                    dark: true
                ) {
                    torch.toggle()
                    camera.setTorch(on: torch)
                }
                .accessibilityIdentifier("snap-light")
            }
            .padding(.horizontal, space(5))
            .padding(.top, safeTop + space(3))
            Spacer()
        }
    }

    private var zoomReset: some View
    {
        VStack {
            Spacer()
            PressScale {
                camera.resetZoom()
                zoom = 0
            } label: {
                T("Zoomed · reset", .label, color: .white)
                    .padding(.horizontal, space(4))
                    .frame(minHeight: 36)
                    .background(Color.black.opacity(0.45),
                                in: RoundedRectangle(cornerRadius: Radius.tag, style: .continuous))
            }
            .accessibilityLabel("Reset zoom")
            .accessibilityIdentifier("snap-zoom-reset")
            .padding(.bottom, safeBottom + space(8) + 84 + space(5))
        }
    }

    private var bottomBar: some View
    {
        VStack {
            Spacer()
            HStack {
                NIconButton(icon: .images, label: "Pick from photos", dark: true) {
                    libraryOpen = true
                }
                .accessibilityIdentifier("snap-library")
                .frame(width: 104)

                shutter

                Group {
                    if mode == .scale {
                        PressScale {
                            goNext(photo: nil)
                        } label: {
                            T("Type it", .label, color: .white)
                                .padding(.horizontal, space(4))
                                .frame(minHeight: 44)
                                .background(Color.black.opacity(0.38),
                                            in: RoundedRectangle(cornerRadius: Radius.chip, style: .continuous))
                        }
                        .accessibilityLabel("Type it instead")
                        .accessibilityIdentifier("snap-type")
                    } else {
                        PressScale {
                            router.replace(.meal(.describe))
                        } label: {
                            T("Describe", .label, color: .white)
                                .lineLimit(1)
                                .padding(.horizontal, space(4))
                                .frame(minHeight: 44)
                                .background(Color.black.opacity(0.38),
                                            in: RoundedRectangle(cornerRadius: Radius.chip, style: .continuous))
                        }
                        .accessibilityLabel("Describe it instead")
                        .accessibilityIdentifier("snap-describe")
                    }
                }
                .frame(width: 104)
            }
            .padding(.horizontal, space(8))
            .padding(.bottom, safeBottom + space(8))
        }
    }

    private var shutter: some View
    {
        let ready = camera.ready
        return PressScale(haptic: false, dim: false) {
            Task { await shoot() }
        } label: {
            ZStack {
                Circle()
                    .stroke(Color.white, lineWidth: 4)
                    .frame(width: 84, height: 84)
                Circle()
                    .fill(busy ? p.gold : Color.white)
                    .frame(width: 66, height: 66)
            }
            .opacity(ready ? 1 : 0.5)
        }
        .disabled(!ready || busy)
        .accessibilityLabel("Take photo")
        .accessibilityIdentifier("shutter")
    }

    private var safeTop: CGFloat
    {
        UIApplication.shared.connectedScenes
            .compactMap { ($0 as? UIWindowScene)?.keyWindow?.safeAreaInsets.top }
            .first ?? 0
    }

    private var safeBottom: CGFloat
    {
        UIApplication.shared.connectedScenes
            .compactMap { ($0 as? UIWindowScene)?.keyWindow?.safeAreaInsets.bottom }
            .first ?? 0
    }

    private func showFocusRing(at point: CGPoint)
    {
        ringTask?.cancel()
        ringPoint = point
        withAnimation(.easeInOut(duration: 0.14)) {
            ringVisible = true
        }
        ringTask = Task {
            try? await Task.sleep(for: .milliseconds(140 + 900))
            guard !Task.isCancelled else {
                return
            }
            withAnimation(.easeInOut(duration: 0.26)) {
                ringVisible = false
            }
        }
    }

    private func requestPermission() async
    {
        let granted = await AVCaptureDevice.requestAccess(for: .video)
        permission = granted ? .authorized : .denied
        // Don't start the camera for a screen you already left.
        if granted, alive, SnapCameraController.hardwareAvailable {
            camera.start()
        }
    }

    private func shoot() async
    {
        guard camera.ready, !busy, !picking else {
            return
        }
        busy = true
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        // Black for a frame, then fade back (expo-camera's animateShutter).
        shutterBlink = true
        Task {
            try? await Task.sleep(for: .milliseconds(40))
            withAnimation(.easeOut(duration: 0.25)) {
                shutterBlink = false
            }
        }
        do {
            let data = try await camera.takePhoto()
            guard alive else {
                busy = false
                return
            }
            // The original goes on; meal and weigh make the upload copy.
            goNext(photo: try Photos.saveOriginal(data))
        } catch {
            busy = false
        }
    }

    private func pickFromLibrary(_ item: PhotosPickerItem) async
    {
        // One photo at a time, and no shutter while it loads.
        guard !picking, !busy else {
            libraryItem = nil
            return
        }
        picking = true
        defer {
            picking = false
            libraryItem = nil
        }
        guard let data = try? await item.loadTransferable(type: Data.self) else {
            return
        }
        // The photo can take a while to come down from iCloud; if you left
        // the camera meanwhile, don't navigate from a screen you're not on.
        guard alive, let original = try? Photos.saveOriginal(data) else {
            return
        }
        goNext(photo: original)
    }

    private func goNext(photo: URL?)
    {
        switch mode {
        case .meal:
            if let photo {
                router.replace(.meal(.photo(photo)))
            } else {
                router.replace(.meal(.describe))
            }
        case .scale:
            router.replace(.weigh(photo: photo))
        }
    }
}

// MARK: - No camera / permission denied

private struct SnapNoCamera: View
{
    @Environment(\.palette) private var p
    @Environment(Router.self) private var router

    let mode: SnapMode
    let canAsk: Bool
    let onAsk: () -> Void

    @State private var libraryItem: PhotosPickerItem?
    @State private var libraryOpen = false
    @State private var alive = false

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                NIconButton(icon: .close, label: "Close") { router.back() }
                Spacer()
            }
            .padding(.horizontal, space(5))
            .padding(.top, safeTop + space(3))

            VStack(alignment: .leading, spacing: space(2)) {
                T(mode == .scale ? "Show nomnom your scale" : "Show nomnom your food", .title)
                T("Snap it or describe it. Photos stay on your phone; only a small copy is sent to read the numbers.",
                  .body, muted: true)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .center)
            .padding(.horizontal, space(6))

            VStack(spacing: space(3)) {
                NButton(
                    canAsk ? "Allow camera" : "Open settings",
                    icon: .camera
                ) {
                    if canAsk {
                        onAsk()
                    } else if let url = URL(string: UIApplication.openSettingsURLString) {
                        UIApplication.shared.open(url)
                    }
                }
                if mode == .scale {
                    NButton("Type it instead", kind: .soft) {
                        router.replace(.weigh(photo: nil))
                    }
                    .accessibilityIdentifier("nocam-type")
                } else {
                    NButton("Describe it instead", kind: .soft) {
                        router.replace(.meal(.describe))
                    }
                    .accessibilityIdentifier("nocam-describe")
                }
                NButton("Pick a photo instead", icon: .images, kind: .ghost) {
                    libraryOpen = true
                }
            }
            .padding(.horizontal, space(5))
            .padding(.bottom, safeBottom + space(6))
        }
        .background(p.ground.ignoresSafeArea())
        .onAppear { alive = true }
        .onDisappear { alive = false }
        .photosPicker(isPresented: $libraryOpen, selection: $libraryItem, matching: .images,
                      preferredItemEncoding: .current)
        .onChange(of: libraryItem) { _, item in
            guard let item else {
                return
            }
            Task { await pickFromLibrary(item) }
        }
    }

    private var safeTop: CGFloat
    {
        UIApplication.shared.connectedScenes
            .compactMap { ($0 as? UIWindowScene)?.keyWindow?.safeAreaInsets.top }
            .first ?? 0
    }

    private var safeBottom: CGFloat
    {
        UIApplication.shared.connectedScenes
            .compactMap { ($0 as? UIWindowScene)?.keyWindow?.safeAreaInsets.bottom }
            .first ?? 0
    }

    private func pickFromLibrary(_ item: PhotosPickerItem) async
    {
        defer { libraryItem = nil }
        guard let data = try? await item.loadTransferable(type: Data.self),
              alive,
              let original = try? Photos.saveOriginal(data)
        else {
            return
        }
        switch mode {
        case .meal:
            router.replace(.meal(.photo(original)))
        case .scale:
            router.replace(.weigh(photo: original))
        }
    }
}
