/**
 * Photo in, number out. The model's best guess shows at once with its
 * questions already answered the likely way, so the fastest log is one tap
 * on "Log it". Answering a question is arithmetic here — no second call.
 */

import { Image } from "expo-image";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { type ComponentRef, useEffect, useMemo, useRef, useState } from "react";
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
import { Breakdown, cleanItems, itemsSum, sameItems, type DraftItem } from "@/components/Breakdown";
import { Button, Chip, IconButton, T } from "@/components/ui";
import { ApiFailure, api, nowWithOffset, requestId, type AnalyzeMealRequest, type MealDraft } from "@/lib/api";
import type { LogMealRequest, PhotoInput } from "../../../lib/contract";
import { rejectedForSure, useHoldWhile } from "@/lib/hold";
import { aiAllowed, consentRoute, readAiConsent } from "@/lib/consent";
import { keepMealPhoto, prepareForUpload } from "@/lib/photos";
import { celebrate, photoFiled, refreshToday } from "@/lib/store";
import { font, radius, space, usePalette } from "@/lib/theme";
import { leaveToSignIn } from "@/lib/session";

type Phase =
  | { kind: "describe" }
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

function initialPhase(uri?: string, describe?: string): Phase
{
  if (uri) {
    return { kind: "reading", step: "preparing" };
  }
  if (describe === "1") {
    return { kind: "describe" };
  }
  return { kind: "draft", draft: typedDraft() };
}

export default function MealScreen()
{
  const { uri, describe } = useLocalSearchParams<{ uri?: string; describe?: string }>();
  const p = usePalette();
  const insets = useSafeAreaInsets();

  const [phase, setPhase] = useState<Phase>(() => initialPhase(uri, describe));
  const [choices, setChoices] = useState<number[]>([]);
  const [typing, setTyping] = useState(() => !uri && describe !== "1");
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState("");
  const [showDetails, setShowDetails] = useState(false);
  /** The breakdown as you edited it; null while it is still the model's. */
  const [items, setItems] = useState<DraftItem[] | null>(null);
  const [reEstimating, setReEstimating] = useState(false);
  const [reEstimateError, setReEstimateError] = useState<string | null>(null);
  const [fromDescribe, setFromDescribe] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveProblem, setSaveProblem] = useState<string | null>(null);
  const upload = useRef<{ uri: string } | null>(null);
  const uploadInput = useRef<PhotoInput | null>(null);
  const lastAnalyze = useRef<AnalyzeMealRequest | null>(null);
  /** Bumped by every estimate request; an answer applies only if it is still the latest. */
  const estimateSeq = useRef(0);
  const reEstimateBusy = useRef(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const draftY = useRef(0);
  const detailsY = useRef(0);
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

  const noteStyle = useMemo(() => ([
    styles.noteInput,
    { backgroundColor: p.sunk, color: p.ink },
  ]), [p.sunk, p.ink]);

  function applyDraft(draft: MealDraft, described: boolean): void
  {
    setFromDescribe(described);
    setItems(null);
    setChoices(draft.questions.map((q) => q.defaultIndex));
    setPhase({ kind: "draft", draft });
  }

  function failAnalyze(error: unknown): void
  {
    if (error instanceof ApiFailure && error.status === 401) {
      void leaveToSignIn();
      return;
    }
    setPhase({
      kind: "failed",
      message: error instanceof Error ? error.message : "Couldn’t read that photo.",
    });
  }

  async function finishAnalyze(req: AnalyzeMealRequest): Promise<void>
  {
    lastAnalyze.current = req;
    const mine = ++estimateSeq.current;
    try {
      const draft = await api.analyzeMeal(req);
      if (mine !== estimateSeq.current) {
        return;
      }
      if (!draft.isFood) {
        setPhase({ kind: "notFood" });
        return;
      }
      const described = !uri && !("imageBase64" in req);
      applyDraft(draft, described);
    } catch (error) {
      if (mine === estimateSeq.current) {
        failAnalyze(error);
      }
    }
  }

  useEffect(() => {
    if (!uri) {
      return;
    }
    let live = true;
    (async () => {
      try {
        const decision = await aiAllowed({ pathname: "/meal", uri });
        if (decision !== "allowed") {
          if (decision === "denied" && live) {
            // Declined: the photo stays on the phone and you type the number.
            router.replace({ pathname: "/meal" });
          }
          return;
        }
        const prepared = await prepareForUpload(uri);
        upload.current = { uri: prepared.uri };
        uploadInput.current = prepared.input;
        if (!live) {
          return;
        }
        setPhase({ kind: "reading", step: "looking" });
        lastAnalyze.current = prepared.input;
        const draft = await api.analyzeMeal(prepared.input);
        if (!live) {
          return;
        }
        if (!draft.isFood) {
          setPhase({ kind: "notFood" });
          return;
        }
        setItems(null);
        setChoices(draft.questions.map((q) => q.defaultIndex));
        setPhase({ kind: "draft", draft });
      } catch (error) {
        if (!live) {
          return;
        }
        failAnalyze(error);
      }
    })();
    return () => {
      live = false;
    };
  }, [uri, attempt]);

  async function estimateFromNote(): Promise<void>
  {
    const trimmed = note.trim();
    if (!trimmed) {
      return;
    }
    const consent = await readAiConsent();
    if (consent === null) {
      router.push(consentRoute({ pathname: "/meal", describe: "1" }));
      return;
    }
    if (consent === "denied") {
      setPhase({ kind: "failed", message: "Reading is off. Turn it on in Settings, or type the number." });
      return;
    }
    setPhase({ kind: "reading", step: "looking" });
    await finishAnalyze({ note: trimmed });
  }

  async function updateEstimate(): Promise<void>
  {
    const input = uploadInput.current;
    const current = phase.kind === "draft" ? phase.draft : null;
    const trimmed = note.trim();
    // Once a log is sent (or timed out and locked), the shown meal must stay what "Try again" sends.
    // The ref stops a second tap landing before the re-render disables the button.
    if (!input || !current || !trimmed || locked || saving || reEstimateBusy.current) {
      return;
    }
    const req: AnalyzeMealRequest = { ...input, note: trimmed };
    lastAnalyze.current = req;
    reEstimateBusy.current = true;
    const mine = ++estimateSeq.current;
    setReEstimating(true);
    setReEstimateError(null);
    try {
      const draft = await api.analyzeMeal(req);
      if (mine !== estimateSeq.current) {
        return;
      }
      if (!draft.isFood) {
        setReEstimateError("That doesn’t sound like food. Try different details.");
        return;
      }
      applyDraft(draft, false);
      setReEstimateError(null);
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 401) {
        void leaveToSignIn();
        return;
      }
      if (mine === estimateSeq.current) {
        setReEstimateError(error instanceof Error ? error.message : "Couldn’t update that estimate.");
      }
    } finally {
      reEstimateBusy.current = false;
      setReEstimating(false);
    }
  }

  function retryAnalyze(): void
  {
    const req = lastAnalyze.current;
    if (req && "imageBase64" in req) {
      setPhase({ kind: "reading", step: "preparing" });
      setAttempt((n) => n + 1);
      return;
    }
    if (req) {
      setPhase({ kind: "reading", step: "looking" });
      void finishAnalyze(req);
      return;
    }
    if (uri) {
      setPhase({ kind: "reading", step: "preparing" });
      setAttempt((n) => n + 1);
    }
  }

  const draft = phase.kind === "draft" ? phase.draft : null;
  const typedKcal = typed.trim() === "" ? null : Number.parseInt(typed, 10);
  const override = typing && typedKcal !== null && Number.isFinite(typedKcal) ? typedKcal : null;

  const shownItems: DraftItem[] = items ?? draft?.items ?? [];
  // Only a real change is sent, so an untouched breakdown logs exactly as before.
  const editedItems = useMemo(() => {
    if (!draft || items === null) {
      return null;
    }
    const clean = cleanItems(items);
    return sameItems(clean, draft.items) ? null : clean;
  }, [draft, items]);

  const kcal = useMemo(() => {
    if (!draft) {
      return 0;
    }
    if (override !== null) {
      return override;
    }
    const delta = draft.questions.reduce((sum, q, i) => sum + (q.options[choices[i] ?? q.defaultIndex]?.kcalDelta ?? 0), 0);
    const base = Math.min(10_000, Math.max(0, draft.estimateKcal + delta));
    // Fixing one food moves the total by that food's change, the same sum the server does.
    const moved = editedItems ? itemsSum(editedItems) - itemsSum(draft.items) : 0;
    return Math.min(10_000, Math.max(0, base + moved));
  }, [draft, choices, override, editedItems]);

  const canLog = draft !== null && !(typing && override === null) && kcal <= 10_000 && !reEstimating;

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
      ...(editedItems ? { items: editedItems } : {}),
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
        void leaveToSignIn();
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
        ref={scroll}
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
              <T variant="title" color={p.accent}>
                {typing ? "Type it in" : "Describe it"}
              </T>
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

        {phase.kind === "describe" ? (
          <View style={{ marginTop: space(6), gap: space(4) }}>
            <TextInput
              autoFocus
              value={note}
              onChangeText={setNote}
              placeholder="What did you eat? e.g. two slices of toast with butter and a flat white"
              placeholderTextColor={p.inkMuted}
              multiline
              maxLength={500}
              style={noteStyle}
              testID="meal-note"
            />
            <Button
              label="Estimate"
              onPress={() => void estimateFromNote()}
              disabled={note.trim() === ""}
              testID="meal-describe-go"
            />
            <Button
              label="Type the number instead"
              kind="ghost"
              onPress={() => {
                setFromDescribe(false);
                setTyping(true);
                setPhase({ kind: "draft", draft: typedDraft() });
              }}
              style={{ alignSelf: "flex-start", paddingHorizontal: 0 }}
            />
          </View>
        ) : null}

        {phase.kind === "notFood" ? (
          <Animated.View entering={FadeIn} style={{ marginTop: space(6), gap: space(2) }}>
            <T variant="title">{uri ? "No food in that one" : "No food in that"}</T>
            <T variant="body" muted>
              {uri ? "Try again with the plate in frame, or type the number." : "Say what you ate, or type the number."}
            </T>
            <View style={{ gap: space(3), marginTop: space(4) }}>
              {uri ? (
                <Button label="Retake" icon="camera" onPress={() => router.replace({ pathname: "/snap", params: { mode: "meal" } })} />
              ) : (
                <Button label="Change description" onPress={() => setPhase({ kind: "describe" })} testID="meal-redescribe" />
              )}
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
              <Button label="Try again" onPress={retryAnalyze} testID="meal-retry" />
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
          <Animated.View
            entering={FadeIn.duration(220)}
            style={{ marginTop: space(5) }}
            onLayout={(e) => {
              draftY.current = e.nativeEvent.layout.y;
            }}
          >
            {uri || fromDescribe ? <T variant="title" testID="meal-title">{draft.title}</T> : null}
            <View style={styles.kcalRow}>
              <T variant="display" numeric testID="meal-kcal">{kcal.toLocaleString()}</T>
              <T variant="label" muted style={{ marginLeft: space(2), marginBottom: space(2) }}>kcal</T>
            </View>
            {uri && !typing && !showDetails && !locked && !saving ? (
              <Button
                label="Not right? Describe it"
                kind="soft"
                icon="sparkle"
                onPress={() => setShowDetails(true)}
                style={styles.addDetails}
                testID="meal-add-details"
              />
            ) : null}
            {uri && showDetails && !locked ? (
              <View
                style={{ marginTop: space(3), gap: space(3) }}
                onLayout={(e) => {
                  detailsY.current = e.nativeEvent.layout.y;
                }}
              >
                <TextInput
                  value={note}
                  onFocus={() => {
                    // The box sits under the photo; lift it to the top once the keyboard is up.
                    setTimeout(() => {
                      scroll.current?.scrollTo({ y: Math.max(0, draftY.current + detailsY.current - space(4)), animated: true });
                    }, 250);
                  }}
                  onChangeText={setNote}
                  autoFocus
                  placeholder="e.g. these are idlis, 3 of them, with sambar"
                  placeholderTextColor={p.inkMuted}
                  multiline
                  maxLength={500}
                  editable={!reEstimating && !saving}
                  style={noteStyle}
                  testID="meal-note"
                />
                {reEstimateError ? <T variant="label" color={p.danger}>{reEstimateError}</T> : null}
                <Button
                  label="Update estimate"
                  onPress={() => void updateEstimate()}
                  loading={reEstimating}
                  disabled={reEstimating || saving || !note.trim()}
                  testID="meal-note-go"
                />
              </View>
            ) : null}
            {fromDescribe && !typing && !locked && !saving ? (
              <Button
                label="Change description"
                kind="ghost"
                onPress={() => setPhase({ kind: "describe" })}
                style={{ marginTop: space(3), alignSelf: "flex-start", paddingHorizontal: 0 }}
              />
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
                        disabled={locked || saving || reEstimating}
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

            {override === null && !typing && (uri || fromDescribe) ? (
              <Breakdown items={shownItems} onChange={setItems} disabled={locked || saving || reEstimating} testID="meal-items" />
            ) : null}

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
  noteInput: {
    borderRadius: radius.row,
    padding: space(4),
    fontFamily: font.body,
    fontSize: 17,
    minHeight: 96,
    textAlignVertical: "top",
  },
  addDetails: { marginTop: space(3), alignSelf: "flex-start", minHeight: 48 },
});
