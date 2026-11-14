/**
 * Photo in, number out. The model's best guess shows at once with its
 * questions already answered the likely way, so the fastest log is one tap
 * on "Log it". Answering a question is arithmetic here — no second call.
 */

import { Image } from "expo-image";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from "react-native";
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Chip, IconButton, T } from "@/components/ui";
import { ApiFailure, api, nowWithOffset, requestId, type MealDraft } from "@/lib/api";
import type { LogMealRequest } from "../../../lib/contract";
import { rejectedForSure, useHoldWhile } from "@/lib/hold";
import { keepMealPhoto, prepareForUpload } from "@/lib/photos";
import { celebrate, photoFiled, refreshToday } from "@/lib/store";
import { font, radius, space, usePalette } from "@/lib/theme";

type Phase =
  | { kind: "reading"; step: "preparing" | "looking" }
  | { kind: "draft"; draft: MealDraft }
  | { kind: "notFood" }
  | { kind: "failed"; message: string };

/** What you type when the photo couldn't be read: a draft with no questions. */
function typedDraft(): MealDraft
{
  return { isFood: true, title: "Meal", estimateKcal: 0, items: [], questions: [] };
}

/**
 * While the photo is read: the real step in words, over a skeleton shaped
 * like the answer (title, number, two rows of choices), so the draft lands
 * where your eye already is instead of jumping in.
 */
function Reading({ step }: { step: "preparing" | "looking" })
{
  const p = usePalette();
  const glow = useSharedValue(0.5);
  useEffect(() => {
    glow.set(withRepeat(withSequence(withTiming(1, { duration: 650 }), withTiming(0.5, { duration: 650 })), -1));
  }, [glow]);
  const style = useAnimatedStyle(() => ({ opacity: glow.value }));
  const bone = { backgroundColor: p.sunk };
  return (
    <View style={{ marginTop: space(5) }} accessibilityLiveRegion="polite">
      <T variant="label" muted>{step === "preparing" ? "Getting the photo ready…" : "Looking at your plate…"}</T>
      <Animated.View style={[{ marginTop: space(4) }, style]}>
        <View style={[styles.bone, bone, { width: "58%", height: 22 }]} />
        <View style={[styles.bone, bone, { width: "38%", height: 56, marginTop: space(3) }]} />
        {[0, 1].map((row) => (
          <View key={row} style={[styles.chips, { marginTop: space(6) }]}>
            {[96, 72, 112].map((w) => (
              <View key={w} style={[styles.bone, bone, { width: w, height: 44, borderRadius: radius.chip }]} />
            ))}
          </View>
        ))}
      </Animated.View>
    </View>
  );
}

export default function MealScreen()
{
  const { uri } = useLocalSearchParams<{ uri?: string }>();
  const p = usePalette();
  const insets = useSafeAreaInsets();

  const [phase, setPhase] = useState<Phase>(uri ? { kind: "reading", step: "preparing" } : { kind: "draft", draft: typedDraft() });
  const [choices, setChoices] = useState<number[]>([]);
  const [typing, setTyping] = useState(!uri);
  const [typed, setTyped] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveProblem, setSaveProblem] = useState<string | null>(null);
  const upload = useRef<{ uri: string } | null>(null);
  /**
   * The request as first sent. If its answer never arrived it may have been
   * logged, so a retry sends exactly this again (same id, same numbers) and
   * the screen stays locked until the server answers.
   */
  const pending = useRef<LogMealRequest | null>(null);
  const [locked, setLocked] = useState(false);
  const alive = useHoldWhile(saving);
  /** Two fast taps must not send two requests (state updates too late for that). */
  const inFlight = useRef(false);

  // Leaving after a log that got no answer: send it once more, unchanged, in
  // the background. Same request id, so it can't log twice.
  useEffect(() => {
    const unsent = pending;
    const photo = upload;
    return () => {
      const req = unsent.current;
      const kept = photo.current?.uri;
      if (!req) {
        return;
      }
      void api.logMeal(req).then(async ({ meal, reward }) => {
        if (kept) {
          await keepMealPhoto(meal.id, kept);
          photoFiled();
        }
        celebrate(reward, { meal });
      }).catch(() => undefined);
    };
  }, []);

  /** Bumped by "Try again" so the effect below reads the photo once more. */
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!uri) {
      return;
    }
    let live = true;
    (async () => {
      try {
        const prepared = await prepareForUpload(uri);
        upload.current = { uri: prepared.uri };
        if (!live) {
          return;
        }
        setPhase({ kind: "reading", step: "looking" });
        const draft = await api.analyzeMeal(prepared.input);
        if (!live) {
          return;
        }
        if (!draft.isFood) {
          setPhase({ kind: "notFood" });
          return;
        }
        setChoices(draft.questions.map((q) => q.defaultIndex));
        setPhase({ kind: "draft", draft });
      } catch (error) {
        if (!live) {
          return;
        }
        if (error instanceof ApiFailure && error.status === 401) {
          router.replace("/sign-in");
          return;
        }
        setPhase({ kind: "failed", message: error instanceof Error ? error.message : "Couldn’t read that photo." });
      }
    })();
    return () => {
      live = false;
    };
  }, [uri, attempt]);

  const draft = phase.kind === "draft" ? phase.draft : null;
  const typedKcal = typed.trim() === "" ? null : Number.parseInt(typed, 10);
  const override = typing && typedKcal !== null && Number.isFinite(typedKcal) ? typedKcal : null;

  const kcal = useMemo(() => {
    if (!draft) {
      return 0;
    }
    if (override !== null) {
      return override;
    }
    const delta = draft.questions.reduce((sum, q, i) => sum + (q.options[choices[i] ?? q.defaultIndex]?.kcalDelta ?? 0), 0);
    return Math.max(0, draft.estimateKcal + delta);
  }, [draft, choices, override]);

  const canLog = draft !== null && !(typing && override === null) && kcal <= 10_000;

  async function log(): Promise<void>
  {
    if (!draft || !canLog || inFlight.current) {
      return;
    }
    inFlight.current = true;
    try {
      await logOnce(draft);
    } finally {
      inFlight.current = false;
    }
  }

  async function logOnce(draft: MealDraft): Promise<void>
  {
    setSaving(true);
    setSaveProblem(null);
    const req: LogMealRequest = pending.current ?? {
      draft,
      choices: draft.questions.map((q, i) => choices[i] ?? q.defaultIndex),
      kcalOverride: override,
      occurredAt: nowWithOffset(),
      clientRequestId: requestId(),
    };
    pending.current = req;
    try {
      const { meal, reward } = await api.logMeal(req);
      if (upload.current) {
        await keepMealPhoto(meal.id, upload.current.uri);
        photoFiled();
      }
      pending.current = null;
      celebrate(reward, { meal });
      void refreshToday().catch(() => undefined);
      if (alive.current) {
        router.back();
      }
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 401) {
        router.replace("/sign-in");
        return;
      }
      if (error instanceof ApiFailure && rejectedForSure(error.status)) {
        pending.current = null;
        setLocked(false);
      } else {
        setLocked(true);
      }
      setSaveProblem(error instanceof Error ? error.message : "Couldn’t log that.");
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: p.ground }}>
      <Stack.Screen options={{ gestureEnabled: !saving }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingTop: insets.top + space(3),
          paddingHorizontal: space(5),
          paddingBottom: space(8),
        }}
      >
        <View style={styles.photoWrap}>
          {uri ? (
            <Image source={{ uri }} style={[styles.photo, { backgroundColor: p.sunk }]} contentFit="cover" transition={120} />
          ) : (
            <View style={[styles.photo, styles.noPhoto, { backgroundColor: p.accentSoft }]}>
              <T variant="title" color={p.accent}>Type it in</T>
            </View>
          )}
          <View style={styles.close}>
            <IconButton
              name="close"
              label="Cancel"
              tone={uri ? "dark" : "plain"}
              onPress={() => {
                if (!saving) {
                  router.back();
                }
              }}
              testID="meal-cancel"
            />
          </View>
        </View>

        {phase.kind === "reading" ? <Reading step={phase.step} /> : null}

        {phase.kind === "notFood" ? (
          <Animated.View entering={FadeIn} style={{ marginTop: space(6), gap: space(2) }}>
            <T variant="title">No food in that one</T>
            <T variant="body" muted>Try again with the plate in frame, or type the number.</T>
            <View style={{ gap: space(3), marginTop: space(4) }}>
              <Button label="Retake" icon="camera" onPress={() => router.replace({ pathname: "/snap", params: { mode: "meal" } })} />
              <Button
                label="Type it instead"
                kind="ghost"
                onPress={() => {
                  setTyping(true);
                  setPhase({ kind: "draft", draft: typedDraft() });
                }}
              />
            </View>
          </Animated.View>
        ) : null}

        {phase.kind === "failed" ? (
          <Animated.View entering={FadeIn} style={{ marginTop: space(6), gap: space(2) }}>
            <T variant="title">Couldn’t read it</T>
            <T variant="body" muted>{phase.message}</T>
            <View style={{ gap: space(3), marginTop: space(4) }}>
              <Button
                label="Try again"
                onPress={() => {
                  setPhase({ kind: "reading", step: "preparing" });
                  setAttempt((n) => n + 1);
                }}
                testID="meal-retry"
              />
              <Button
                label="Type it instead"
                kind="ghost"
                onPress={() => {
                  setTyping(true);
                  setPhase({ kind: "draft", draft: typedDraft() });
                }}
              />
            </View>
          </Animated.View>
        ) : null}

        {draft ? (
          <Animated.View entering={FadeIn.duration(220)} style={{ marginTop: space(5) }}>
            {uri ? <T variant="title" testID="meal-title">{draft.title}</T> : null}
            <View style={styles.kcalRow}>
              <T variant="display" numeric testID="meal-kcal">{kcal.toLocaleString()}</T>
              <T variant="label" muted style={{ marginLeft: space(2), marginBottom: space(2) }}>kcal</T>
            </View>
            {draft.items.length > 0 && override === null ? (
              <T variant="small" muted>
                {draft.items.map((item) => `${item.name} ${item.kcal}`).join("  ·  ")}
              </T>
            ) : null}

            {locked ? (
              <T variant="small" muted style={{ marginTop: space(4) }}>
                Not sure that went through. Trying again sends the same meal, so it can’t log twice.
              </T>
            ) : null}

            {override === null && !typing
              ? draft.questions.map((question, qi) => (
                <View key={question.id} style={{ marginTop: space(6) }}>
                  <T variant="label">{question.text}</T>
                  <View style={styles.chips}>
                    {question.options.map((option, oi) => (
                      <Chip
                        key={option.label}
                        label={option.label}
                        selected={(choices[qi] ?? question.defaultIndex) === oi}
                        disabled={locked || saving}
                        onPress={() => setChoices((current) => {
                          const copy = draft.questions.map((q, i) => current[i] ?? q.defaultIndex);
                          copy[qi] = oi;
                          return copy;
                        })}
                        testID={`q${qi}-o${oi}`}
                      />
                    ))}
                  </View>
                </View>
              ))
              : null}

            {typing ? (
              <View style={{ marginTop: space(6), gap: space(2) }}>
                <T variant="label">How many calories?</T>
                <TextInput
                  editable={!locked && !saving}
                  value={typed}
                  onChangeText={(text) => setTyped(text.replace(/[^0-9]/g, ""))}
                  keyboardType="number-pad"
                  maxLength={5}
                  autoFocus
                  placeholder={draft.estimateKcal > 0 ? String(draft.estimateKcal) : "e.g. 450"}
                  placeholderTextColor={p.inkMuted}
                  style={[styles.input, { backgroundColor: p.sunk, color: p.ink }]}
                  testID="meal-typed"
                />
                {uri && !locked ? (
                  <Button
                    label="Use the estimate"
                    kind="ghost"
                    onPress={() => {
                      setTyping(false);
                      setTyped("");
                    }}
                    style={{ alignSelf: "flex-start", paddingHorizontal: 0 }}
                  />
                ) : null}
              </View>
            ) : locked ? null : (
              <Button
                label="Type my own number"
                kind="ghost"
                onPress={() => setTyping(true)}
                style={{ marginTop: space(4), alignSelf: "flex-start", paddingHorizontal: 0 }}
              />
            )}
          </Animated.View>
        ) : null}
      </ScrollView>

      {draft ? (
        <View style={{ paddingHorizontal: space(5), paddingBottom: insets.bottom + space(4), paddingTop: space(2) }}>
          {saveProblem ? <T variant="label" color={p.danger} style={{ marginBottom: space(3) }}>{saveProblem}</T> : null}
          <Button
            label={saveProblem ? "Try again" : "Log it"}
            icon="check"
            onPress={() => void log()}
            loading={saving}
            disabled={!canLog}
            testID="meal-log"
          />
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  photoWrap: { borderRadius: radius.card, overflow: "hidden" },
  photo: { width: "100%", aspectRatio: 4 / 3, borderRadius: radius.card },
  noPhoto: { aspectRatio: 2.4, alignItems: "center", justifyContent: "center" },
  close: { position: "absolute", top: space(3), right: space(3) },
  bone: { borderRadius: radius.row },
  kcalRow: { flexDirection: "row", alignItems: "flex-end", marginTop: space(1) },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space(2), marginTop: space(3) },
  input: {
    minHeight: 60,
    borderRadius: radius.row,
    paddingHorizontal: space(4),
    fontFamily: font.display,
    fontSize: 28,
  },
});
