/**
 * The camera, for a plate or a scale. One shutter, a gallery button for the
 * photo you already took, and (for the scale) a way to type the number.
 * Tap anywhere to focus there, pinch to zoom, and a light for dim tables.
 * Focus stays continuous until you tap.
 */

import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import * as Linking from "expo-linking";
import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { PanResponder, Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, IconButton, PressScale, T } from "@/components/ui";
import { withPhotoConsent } from "@/lib/consent";
import { useHoldWhile } from "@/lib/hold";
import { radius, space, usePalette } from "@/lib/theme";

type Mode = "meal" | "scale";

/** expo-camera 58 has no focus point; patches/expo-camera adds `focusAt`. */
type Focusable = { focusAt?: (x: number, y: number) => Promise<void> };

const RING = 72;
const TAP_SLOP = 10;
const PINCH_PX_PER_FULL_ZOOM = 320;

function distance(touches: readonly { pageX: number; pageY: number }[]): number
{
  return Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
}

/** The square that shows where the camera is focusing. */
function useFocusRing()
{
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const shown = useSharedValue(0);
  const style = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [
      { translateX: x.get() - RING / 2 },
      { translateY: y.get() - RING / 2 },
      { scale: 1.25 - shown.get() * 0.25 },
    ],
  }));
  function show(atX: number, atY: number): void
  {
    x.set(atX);
    y.set(atY);
    shown.set(withSequence(withTiming(1, { duration: 140 }), withTiming(1, { duration: 900 }), withTiming(0, { duration: 260 })));
  }
  return { style, show };
}

/** One finger taps to focus; two fingers pinch to zoom. A pinch never focuses. */
class CameraGestures
{
  private zoom = 0;
  private pinch: { dist: number; zoom: number } | null = null;
  private pinched = false;
  private camera: Focusable | null = null;
  readonly handlers;

  constructor(private onZoom: (zoom: number) => void, onTap: (x: number, y: number) => void)
  {
    this.handlers = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        this.pinch = null;
        this.pinched = false;
      },
      onPanResponderMove: (event) => {
        const touches = event.nativeEvent.touches;
        if (touches.length < 2) {
          return;
        }
        this.pinched = true;
        const dist = distance(touches);
        if (!this.pinch) {
          this.pinch = { dist, zoom: this.zoom };
          return;
        }
        this.setZoom(this.pinch.zoom + (dist - this.pinch.dist) / PINCH_PX_PER_FULL_ZOOM);
      },
      onPanResponderRelease: (event, state) => {
        if (this.pinched || Math.abs(state.dx) > TAP_SLOP || Math.abs(state.dy) > TAP_SLOP) {
          return;
        }
        const { locationX, locationY } = event.nativeEvent;
        onTap(locationX, locationY);
        void this.camera?.focusAt?.(locationX, locationY)?.catch(() => undefined);
      },
    }).panHandlers;
  }

  /** Callback ref for the CameraView, so a tap can focus it. */
  attach = (view: CameraView | null): void => {
    this.camera = view as unknown as Focusable | null;
  };

  resetZoom(): void
  {
    this.setZoom(0);
  }

  private setZoom(value: number): void
  {
    this.zoom = Math.round(Math.max(0, Math.min(1, value)) * 100) / 100;
    this.onZoom(this.zoom);
  }
}

function next(mode: Mode, uri: string | null): void
{
  const pathname = mode === "scale" ? "/weigh" : "/meal";
  if (!uri) {
    router.replace({ pathname });
    return;
  }
  void withPhotoConsent(
    { pathname, uri },
    () => router.replace({ pathname, params: { uri } }),
    () => router.replace({ pathname }),
    { replace: true },
  );
}

function describeInstead(): void
{
  void withPhotoConsent(
    { pathname: "/meal", describe: "1" },
    () => router.replace({ pathname: "/meal", params: { describe: "1" } }),
    () => router.replace({ pathname: "/meal" }),
    { replace: true },
  );
}

async function fromLibrary(mode: Mode): Promise<void>
{
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: "images", quality: 0.7 });
  if (!picked.canceled && picked.assets[0]) {
    next(mode, picked.assets[0].uri);
  }
}

function NoCamera({ mode, canAsk, onAsk }: { mode: Mode; canAsk: boolean; onAsk: () => void })
{
  const p = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.fill, { backgroundColor: p.ground, paddingTop: insets.top + space(3), paddingBottom: insets.bottom + space(6) }]}>
      <View style={{ paddingHorizontal: space(5) }}>
        <IconButton name="close" label="Close" onPress={() => router.back()} />
      </View>
      <View style={{ flex: 1, justifyContent: "center", paddingHorizontal: space(6) }}>
        <T variant="title">{mode === "scale" ? "Show nomnom your scale" : "Show nomnom your food"}</T>
        <T variant="body" muted style={{ marginTop: space(2) }}>
          Snap it or describe it. Photos stay on your phone; only a small copy is sent to read the numbers.
        </T>
      </View>
      <View style={{ paddingHorizontal: space(5), gap: space(3) }}>
        <Button
          label={canAsk ? "Allow camera" : "Open settings"}
          icon="camera"
          onPress={canAsk ? onAsk : () => void Linking.openSettings()}
        />
        {mode === "scale" ? (
          <Button label="Type it instead" kind="soft" onPress={() => next("scale", null)} testID="nocam-type" />
        ) : (
          <Button
            label="Describe it instead"
            kind="soft"
            onPress={describeInstead}
            testID="nocam-describe"
          />
        )}
        <Button label="Pick a photo instead" kind="ghost" icon="images" onPress={() => void fromLibrary(mode)} />
      </View>
    </View>
  );
}

export default function Snap()
{
  const params = useLocalSearchParams<{ mode?: string }>();
  const mode: Mode = params.mode === "scale" ? "scale" : "meal";
  const insets = useSafeAreaInsets();
  const p = usePalette();
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const alive = useHoldWhile(busy);
  const [zoom, setZoom] = useState(0);
  const [torch, setTorch] = useState(false);
  const ring = useFocusRing();
  const [gestures] = useState(() => new CameraGestures(setZoom, (x, y) => {
    ring.show(x, y);
    void Haptics.selectionAsync();
  }));

  if (!permission) {
    return <View style={[styles.fill, { backgroundColor: "#000" }]} />;
  }
  if (!permission.granted) {
    return <NoCamera mode={mode} canAsk={permission.canAskAgain} onAsk={() => void requestPermission()} />;
  }

  async function shoot(): Promise<void>
  {
    if (!camera.current || !ready || busy) {
      return;
    }
    setBusy(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const shot = await camera.current.takePictureAsync({ quality: 0.6, shutterSound: false });
      if (alive.current) {
        next(mode, shot.uri);
      }
    } catch {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.fill, { backgroundColor: "#000" }]}>
      <CameraView
        ref={(view) => {
          camera.current = view;
          gestures.attach(view);
        }}
        style={StyleSheet.absoluteFill}
        facing="back"
        animateShutter
        zoom={zoom}
        enableTorch={torch}
        onCameraReady={() => setReady(true)}
      />
      <View style={StyleSheet.absoluteFill} {...gestures.handlers} testID="focus-area" />
      <Animated.View pointerEvents="none" style={[styles.ring, ring.style]} />

      {mode === "scale" ? (
        <View pointerEvents="none" style={styles.guideWrap}>
          <View style={styles.guide} />
          <T variant="label" color="#FFFFFF" style={styles.hint}>Fit the display in the box</T>
        </View>
      ) : (
        <View pointerEvents="none" style={[styles.topHint, { top: insets.top + space(4) }]}>
          <T variant="label" color="#FFFFFF" style={styles.hint}>Get the whole plate in · tap to focus</T>
        </View>
      )}

      <View style={[styles.topBar, { top: insets.top + space(3) }]}>
        <IconButton name="close" label="Close" tone="dark" onPress={() => !busy && router.back()} testID="snap-close" />
      </View>
      <View style={[styles.topBar, styles.topRight, { top: insets.top + space(3) }]}>
        <IconButton
          name={torch ? "flash" : "flashOff"}
          label={torch ? "Light off" : "Light on"}
          tone="dark"
          onPress={() => setTorch((on) => !on)}
          testID="snap-light"
        />
      </View>

      {zoom > 0 ? (
        <View style={[styles.zoomWrap, { bottom: insets.bottom + space(8) + 84 + space(5) }]}>
          <PressScale onPress={() => gestures.resetZoom()} accessibilityLabel="Reset zoom" style={styles.zoomChip} testID="snap-zoom-reset">
            <T variant="label" color="#FFFFFF">Zoomed · reset</T>
          </PressScale>
        </View>
      ) : null}

      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + space(8) }]}>
        <View style={styles.side}>
          <IconButton name="images" label="Pick from photos" tone="dark" onPress={() => void fromLibrary(mode)} testID="snap-library" />
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Take photo"
          onPress={() => void shoot()}
          disabled={!ready || busy}
          testID="shutter"
          style={({ pressed }) => [styles.shutterRing, { opacity: ready ? 1 : 0.5, transform: [{ scale: pressed ? 0.94 : 1 }] }]}
        >
          <View style={[styles.shutter, { backgroundColor: busy ? p.gold : "#FFFFFF" }]} />
        </Pressable>

        <View style={styles.side}>
          {mode === "scale" ? (
            <PressScale onPress={() => next("scale", null)} accessibilityLabel="Type it instead" style={styles.typeIt} testID="snap-type">
              <T variant="label" color="#FFFFFF">Type it</T>
            </PressScale>
          ) : (
            <PressScale
              onPress={describeInstead}
              accessibilityLabel="Describe it instead"
              style={styles.typeIt}
              testID="snap-describe"
            >
              <T variant="label" color="#FFFFFF" numberOfLines={1}>Describe</T>
            </PressScale>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  topBar: { position: "absolute", left: space(5) },
  topRight: { left: undefined, right: space(5) },
  ring: {
    position: "absolute",
    left: 0,
    top: 0,
    width: RING,
    height: RING,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  zoomWrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  zoomChip: {
    backgroundColor: "rgba(0,0,0,0.45)",
    borderRadius: radius.tag,
    paddingHorizontal: space(4),
    minHeight: 36,
    justifyContent: "center",
  },
  topHint: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  hint: {
    backgroundColor: "rgba(0,0,0,0.38)",
    borderRadius: radius.tag,
    paddingHorizontal: space(4),
    paddingVertical: space(2),
    overflow: "hidden",
  },
  guideWrap: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", gap: space(4) },
  guide: {
    width: "78%",
    aspectRatio: 1.7,
    borderRadius: radius.card,
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.9)",
  },
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space(8),
  },
  side: { width: 104, alignItems: "center" },
  shutterRing: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 4,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  shutter: { width: 66, height: 66, borderRadius: 33 },
  typeIt: {
    backgroundColor: "rgba(0,0,0,0.38)",
    borderRadius: radius.chip,
    paddingHorizontal: space(4),
    minHeight: 44,
    justifyContent: "center",
  },
});
