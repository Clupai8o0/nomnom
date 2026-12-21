/**
 * Scale photo in, kilos out. The reading lands in a big number you can nudge
 * by a tenth either way before saving; with no photo it starts from your
 * last weigh-in and you nudge from there.
 */

import { Image } from "expo-image";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, StyleSheet, TextInput, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/Icon";
import { Button, IconButton, PressScale, T } from "@/components/ui";
import { ApiFailure, api, nowWithOffset, requestId } from "@/lib/api";
import type { LogWeightRequest } from "../../../lib/contract";
import { rejectedForSure, useHoldWhile } from "@/lib/hold";
import { aiAllowed } from "@/lib/consent";
import { prepareForUpload } from "@/lib/photos";
import { celebrate, refreshToday, useAppState } from "@/lib/store";
import { font, radius, space, usePalette } from "@/lib/theme";
import { leaveToSignIn } from "@/lib/session";

const MIN_KG = 20;
const MAX_KG = 400;

function clampKg(kg: number): number
{
  return Math.min(MAX_KG, Math.max(MIN_KG, Math.round(kg * 10) / 10));
}

function Stepper({ icon, onPress, label, disabled }: { icon: "plus" | "minus"; onPress: () => void; label: string; disabled?: boolean })
{
  const p = usePalette();
  return (
    <PressScale onPress={onPress} accessibilityLabel={label} disabled={disabled} style={[styles.step, { backgroundColor: p.sunk }]}>
      <Icon name={icon} size={26} color={p.ink} />
    </PressScale>
  );
}

export default function Weigh()
{
  const { uri } = useLocalSearchParams<{ uri?: string }>();
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { today } = useAppState();

  const [reading, setReading] = useState(Boolean(uri));
  const [note, setNote] = useState<string | null>(null);
  const [text, setText] = useState(today?.weighIn ? today.weighIn.kg.toFixed(1) : "");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [fromPhoto, setFromPhoto] = useState(false);
  /** The weigh-in as first sent; resent unchanged until the server answers. See meal.tsx. */
  const pending = useRef<LogWeightRequest | null>(null);
  const [locked, setLocked] = useState(false);
  const alive = useHoldWhile(saving);
  /** Two fast taps must not send two requests (state updates too late for that). */
  const inFlight = useRef(false);

  // Leaving after a save that got no answer: send it once more, unchanged.
  useEffect(() => {
    const unsent = pending;
    return () => {
      const req = unsent.current;
      if (req) {
        void api.logWeight(req).then(({ weighIn, reward }) => celebrate(reward, { weighIn })).catch(() => undefined);
      }
    };
  }, []);
  /** Once you type or nudge, a late scale reading never overwrites you. */
  const touched = useRef(false);
  /** Same, as state, so Save can wait for the reading unless you've typed. */
  const [typed, setTyped] = useState(false);

  useEffect(() => {
    if (!uri) {
      return;
    }
    let live = true;
    (async () => {
      try {
        const decision = await aiAllowed({ pathname: "/weigh", uri });
        if (decision !== "allowed") {
          // Not answered yet: the consent screen is already up; leave it.
          if (decision === "denied" && live) {
            router.replace({ pathname: "/weigh" });
          }
          return;
        }
        const prepared = await prepareForUpload(uri);
        const result = await api.readWeight(prepared.input);
        if (!live) {
          return;
        }
        if (touched.current) {
          return;
        }
        if (result.kg !== null && result.kg >= MIN_KG && result.kg <= MAX_KG) {
          setText(clampKg(result.kg).toFixed(1));
          setFromPhoto(true);
          setNote(result.shownAs && !/kg/i.test(result.shownAs) ? `Read ${result.shownAs}` : null);
        } else {
          setNote("Couldn't read the display. Type it in.");
        }
      } catch (error) {
        if (error instanceof ApiFailure && error.status === 401) {
          void leaveToSignIn();
          return;
        }
        if (live && !touched.current) {
          setNote("Couldn't read the display. Type it in.");
        }
      } finally {
        if (live) {
          setReading(false);
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [uri]);

  const kg = Number.parseFloat(text.replace(",", "."));
  const valid = Number.isFinite(kg) && kg >= MIN_KG && kg <= MAX_KG;

  function nudge(by: number): void
  {
    const base = Number.isFinite(kg) ? kg : (today?.weighIn?.kg ?? 70);
    touched.current = true;
    setTyped(true);
    setText(clampKg(base + by).toFixed(1));
    setFromPhoto(false);
  }

  async function save(): Promise<void>
  {
    if (!valid || inFlight.current) {
      return;
    }
    touched.current = true;
    inFlight.current = true;
    try {
      await saveOnce();
    } finally {
      inFlight.current = false;
    }
  }

  async function saveOnce(): Promise<void>
  {
    setSaving(true);
    setProblem(null);
    const req: LogWeightRequest = pending.current ?? {
      kg: clampKg(kg),
      fromPhoto,
      measuredAt: nowWithOffset(),
      clientRequestId: requestId(),
    };
    pending.current = req;
    try {
      const { weighIn, reward } = await api.logWeight(req);
      pending.current = null;
      celebrate(reward, { weighIn });
      void refreshToday().catch(() => undefined);
      if (alive.current) {
        router.back();
      }
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 401) {
        void leaveToSignIn();
        return;
      }
      if (error instanceof ApiFailure && rejectedForSure(error.status)) {
        pending.current = null;
        setLocked(false);
      } else {
        setLocked(true);
      }
      setProblem(error instanceof Error ? error.message : "Couldn’t save that.");
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={{ flex: 1, backgroundColor: p.ground }}
    >
      {/* Insets live on this inner view: "padding" replaces the outer view's paddingBottom with the keyboard height. */}
      <View style={{ flex: 1, paddingTop: insets.top + space(3), paddingBottom: insets.bottom + space(4) }}>
        <Stack.Screen options={{ gestureEnabled: !saving }} />
        <View style={styles.header}>
          <T variant="title">Weigh-in</T>
          <IconButton
            name="close"
            label="Cancel"
            onPress={() => {
              if (!saving) {
                router.back();
              }
            }}
            testID="weigh-cancel"
          />
        </View>

        {uri ? (
          <View style={{ paddingHorizontal: space(5), marginTop: space(4) }}>
            <Image source={{ uri }} style={[styles.photo, { backgroundColor: p.sunk }]} contentFit="cover" />
          </View>
        ) : null}

        <View style={styles.center}>
          <Animated.View entering={FadeIn} style={{ alignItems: "center", width: "100%" }}>
            <View style={styles.readout}>
              <Stepper icon="minus" label="Down a tenth" onPress={() => nudge(-0.1)} disabled={locked || saving} />
              <View style={{ flex: 1, alignItems: "center" }}>
                <TextInput
                  editable={!locked && !saving}
                  value={text}
                  onChangeText={(value) => {
                    touched.current = true;
                    setTyped(true);
                    setText(value.replace(/[^0-9.,]/g, ""));
                    setFromPhoto(false);
                  }}
                  keyboardType="decimal-pad"
                  maxLength={5}
                  placeholder="—"
                  placeholderTextColor={p.inkMuted}
                  style={[styles.number, { color: p.ink, fontVariant: ["tabular-nums"] }]}
                  testID="weigh-kg"
                />
                <T variant="label" muted>kg</T>
              </View>
              <Stepper icon="plus" label="Up a tenth" onPress={() => nudge(0.1)} disabled={locked || saving} />
            </View>
            {reading ? <T variant="small" muted style={{ marginTop: space(4) }}>Reading the scale…</T> : null}
            {!reading && note ? <T variant="small" muted style={{ marginTop: space(4) }}>{note}</T> : null}
            {locked ? (
              <T variant="small" muted style={{ marginTop: space(4), textAlign: "center" }}>
                Not sure that went through. Trying again sends the same number, so it can’t log twice.
              </T>
            ) : null}
          </Animated.View>
        </View>

        <View style={{ paddingHorizontal: space(5) }}>
          {problem ? <T variant="label" color={p.danger} style={{ marginBottom: space(3) }}>{problem}</T> : null}
          <Button label={locked ? "Try again" : "Save"} icon="check" onPress={() => void save()} loading={saving} disabled={!valid || (reading && !typed)} testID="weigh-save" />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space(5) },
  photo: { width: "100%", height: 168, borderRadius: radius.card },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: space(5) },
  readout: { flexDirection: "row", alignItems: "center", width: "100%", gap: space(3) },
  step: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center" },
  number: {
    fontFamily: font.display,
    fontSize: 72,
    lineHeight: 80,
    letterSpacing: -1.6,
    textAlign: "center",
    minWidth: 180,
    padding: 0,
  },
});
