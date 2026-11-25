/**
 * One screen, six steps: goal, screening, body, about you, movement, your number.
 * First run from home opens on the picture tour; edit mode from Settings skips it
 * and prefills via GET /profile. Look follows design/onboarding.html (approved
 * 14 Nov 2026): soft tiles and rows, never capsules, one action at the bottom.
 */

import * as SecureStore from "expo-secure-store";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CheckRow, Dots, Field, Tile, TileRow, fieldInput, useCount } from "@/components/onboarding/parts";
import { Tour } from "@/components/onboarding/Tour";
import { Button, IconButton, PressScale, T } from "@/components/ui";
import {
  ApiFailure,
  api,
  type Goal,
  type Pace,
  type Sex,
  type TargetOption,
  type TargetOptions,
} from "@/lib/api";
import { readAiConsent } from "@/lib/consent";
import { refreshToday } from "@/lib/store";
import { font, space, usePalette } from "@/lib/theme";
import { leaveToSignIn } from "@/lib/session";

const STEPS = 6;
const SKIP_KEY = "nomnom_onboarding_skipped";
const THIS_YEAR = new Date().getFullYear();

const GOALS: { value: Goal; label: string; subtitle: string; spoken: string; art: number }[] = [
  { value: "LOSE", label: "Lose", subtitle: "Eat a bit less", spoken: "Lose weight",
    art: require("../../assets/onboarding/goal-lose.jpg") },
  { value: "KEEP", label: "Keep", subtitle: "Stay steady", spoken: "Keep my weight",
    art: require("../../assets/onboarding/goal-keep.jpg") },
  { value: "GAIN", label: "Gain", subtitle: "Build up", spoken: "Gain weight",
    art: require("../../assets/onboarding/goal-gain.jpg") },
  { value: "TRACK", label: "Just track", subtitle: "No number", spoken: "Just track, no daily number",
    art: require("../../assets/onboarding/goal-track.jpg") },
];

const SCREENING = [
  "Pregnant or breastfeeding",
  "Kidney disease",
  "Insulin or diabetes tablets",
  "Eating disorder, now or before",
  "A doctor or dietitian set my diet",
] as const;

const MOVEMENT: { level: number; title: string; body: string }[] = [
  { level: 1, title: "Mostly sitting", body: "Errands and chores, little exercise." },
  { level: 2, title: "Some walking", body: "About an hour of brisk walking, or a job on your feet." },
  { level: 3, title: "Active", body: "About two hours of walking and sport, or a busy standing job." },
  { level: 4, title: "Very active", body: "Hard physical work, or 2+ hours of hard training." },
];

const LOSE_PACE: { pace: Pace; label: string }[] = [
  { pace: "GENTLE", label: "Gentle" },
  { pace: "STEADY", label: "Steady" },
  { pace: "FASTER", label: "Faster" },
];

const GAIN_PACE: { pace: Pace; label: string }[] = [
  { pace: "LEAN", label: "Lean" },
  { pace: "FASTER", label: "Faster" },
];

function round1(n: number): number
{
  return Math.round(n * 10) / 10;
}

function cmToFtIn(cm: number): { ft: number; inch: number }
{
  const totalIn = Math.round(cm / 2.54);
  return { ft: Math.floor(totalIn / 12), inch: totalIn % 12 };
}

function ftInToCm(ft: number, inch: number): number
{
  return round1((ft * 12 + inch) * 2.54);
}

function kgToLb(kg: number): number
{
  return round1(kg / 0.45359237);
}

function lbToKg(lb: number): number
{
  return round1(lb * 0.45359237);
}

function aboutPayload(
  sex: Sex,
  birthYear: number,
  heightCm: number,
  weightKg: number,
  activity: number,
  noAutoTarget: boolean,
)
{
  return { sex, birthYear, heightCm, weightKg, activity, noAutoTarget };
}

function savePayload(
  answers: ReturnType<typeof aboutPayload>,
  goal: Goal,
  pace: Pace | null,
  applyTarget: boolean,
)
{
  return { ...answers, goal, pace, applyTarget };
}

export default function Onboarding()
{
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const edit = mode === "edit";
  const reduced = useReducedMotion();

  // The pictures play once, on the first run only.
  const [tour, setTour] = useState(!edit);
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState<Goal>("KEEP");
  const [screenNone, setScreenNone] = useState(true);
  const [screening, setScreening] = useState<boolean[]>(SCREENING.map(() => false));
  // We never store which item applied, only that one did. Edit mode shows that as its own row.
  const [screenStored, setScreenStored] = useState(false);
  const [showStored, setShowStored] = useState(false);
  const [sex, setSex] = useState<Sex>("FEMALE");
  const [birthYearText, setBirthYearText] = useState("");
  const [heightMetric, setHeightMetric] = useState(true);
  const [heightCmText, setHeightCmText] = useState("");
  const [heightFtText, setHeightFtText] = useState("");
  const [heightInText, setHeightInText] = useState("");
  const [weightMetric, setWeightMetric] = useState(true);
  const [weightKgText, setWeightKgText] = useState("");
  const [weightLbText, setWeightLbText] = useState("");
  const [activity, setActivity] = useState(1);
  const [aboutError, setAboutError] = useState<string | null>(null);

  const [suggest, setSuggest] = useState<TargetOptions | null>(null);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [suggestError, setSuggestError] = useState<string | null>(null);
  const [pace, setPace] = useState<Pace | null>("STEADY");
  const [clinicianKcalText, setClinicianKcalText] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [prefillLoading, setPrefillLoading] = useState(edit);
  const savingRef = useRef(false);

  const noAutoTarget = !screenNone;

  const answers = useMemo(() => {
    const birthYear = Number.parseInt(birthYearText, 10);
    let heightCm = 0;
    if (heightMetric) {
      heightCm = round1(Number.parseFloat(heightCmText));
    } else {
      const ft = Number.parseInt(heightFtText, 10);
      const inch = Number.parseInt(heightInText, 10);
      if (Number.isFinite(ft) && Number.isFinite(inch)) {
        heightCm = ftInToCm(ft, inch);
      }
    }
    let weightKg = 0;
    if (weightMetric) {
      weightKg = round1(Number.parseFloat(weightKgText));
    } else {
      const lb = Number.parseFloat(weightLbText);
      if (Number.isFinite(lb)) {
        weightKg = lbToKg(lb);
      }
    }
    return aboutPayload(sex, birthYear, heightCm, weightKg, activity, noAutoTarget);
  }, [
    sex, birthYearText, heightMetric, heightCmText, heightFtText, heightInText,
    weightMetric, weightKgText, weightLbText, activity, noAutoTarget,
  ]);

  // Only the newest request may land: an older one finishing late could show
  // numbers after a screening "yes" was added.
  const suggestRequest = useRef(0);
  const loadSuggest = useCallback(async (nextGoal: Goal) => {
    if (nextGoal === "TRACK") {
      return;
    }
    const mine = ++suggestRequest.current;
    setSuggest(null);
    setSuggestLoading(true);
    setSuggestError(null);
    try {
      const result = await api.suggest(answers);
      if (mine !== suggestRequest.current) {
        return;
      }
      setSuggest(result);
      const allowed = (candidate: Pace | null) => result.options.some((o) => o.goal === nextGoal && o.pace === candidate);
      if (nextGoal === "LOSE") {
        setPace((current) => (allowed(current) ? current : result.defaultLosePace));
      } else if (nextGoal === "GAIN") {
        setPace((current) => (allowed(current) ? current : "LEAN"));
      } else {
        setPace(null);
      }
    } catch (error) {
      if (mine !== suggestRequest.current) {
        return;
      }
      if (error instanceof ApiFailure && error.status === 401) {
        void leaveToSignIn();
        return;
      }
      setSuggestError(error instanceof Error ? error.message : "Couldn't load a suggestion.");
    } finally {
      if (mine === suggestRequest.current) {
        setSuggestLoading(false);
      }
    }
  }, [answers]);

  useEffect(() => {
    if (!edit) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const view = await api.profile();
        if (cancelled) {
          return;
        }
        const prof = view.profile;
        const weight = view.latestWeightKg ?? prof?.weightKg;
        if (prof) {
          setGoal(prof.goal);
          setSex(prof.sex);
          setBirthYearText(String(prof.birthYear));
          setHeightCmText(String(prof.heightCm));
          const { ft, inch } = cmToFtIn(prof.heightCm);
          setHeightFtText(String(ft));
          setHeightInText(String(inch));
          setScreenNone(!prof.noAutoTarget);
          setScreenStored(prof.noAutoTarget);
          setShowStored(prof.noAutoTarget);
          setActivity(prof.activity);
          if (prof.pace) {
            setPace(prof.pace);
          }
        }
        if (weight != null) {
          setWeightKgText(String(weight));
          setWeightLbText(String(kgToLb(weight)));
        }
      } catch {
        // Edit mode still works with blanks.
      } finally {
        if (!cancelled) {
          setPrefillLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [edit]);

  // Android back walks back one step, then to the pictures, before it leaves.
  useEffect(() => {
    if (tour || prefillLoading) {
      return;
    }
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      // Back with the number pad up closes the pad, not the step.
      if (Keyboard.isVisible()) {
        Keyboard.dismiss();
        return true;
      }
      if (saving) {
        return true;
      }
      if (step > 0) {
        goBack();
        return true;
      }
      if (!edit) {
        setTour(true);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  });

  async function finish(
    save: Parameters<typeof api.saveProfile>[0],
    nav: "home" | "back" | "settings",
    extraTarget?: number,
  ): Promise<void>
  {
    // A second tap (or a different save button) must not start a second write.
    if (savingRef.current) {
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      await api.saveProfile(save);
      if (extraTarget != null) {
        await api.setTarget({ kcal: extraTarget, setByClinician: true });
      }
      await refreshToday().catch(() => undefined);
      if (nav === "back") {
        router.back();
      } else if (nav === "settings") {
        router.replace("/settings");
      } else {
        const consent = await readAiConsent();
        if (consent === null && !edit) {
          router.replace({ pathname: "/consent", params: { pathname: "/" } });
        } else {
          router.replace("/");
        }
      }
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 401) {
        void leaveToSignIn();
        return;
      }
      setSaveError(error instanceof Error ? error.message : "Couldn't save that.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function skipForNow(): Promise<void>
  {
    await SecureStore.setItemAsync(SKIP_KEY, "1").catch(() => undefined);
    router.back();
  }

  function toggleScreening(index: number): void
  {
    const next = [...screening];
    next[index] = !next[index];
    setScreening(next);
    setScreenNone(!next.some(Boolean) && !screenStored);
  }

  function toggleStored(): void
  {
    const next = !screenStored;
    setScreenStored(next);
    setScreenNone(!next && !screening.some(Boolean));
  }

  function selectNone(): void
  {
    setScreenNone(true);
    setScreenStored(false);
    setScreening(SCREENING.map(() => false));
  }

  function toggleHeightUnit(): void
  {
    if (heightMetric) {
      const cm = Number.parseFloat(heightCmText);
      if (Number.isFinite(cm)) {
        const { ft, inch } = cmToFtIn(cm);
        setHeightFtText(String(ft));
        setHeightInText(String(inch));
      }
    } else if (answers.heightCm > 0) {
      setHeightCmText(String(answers.heightCm));
    }
    setHeightMetric(!heightMetric);
  }

  function toggleWeightUnit(): void
  {
    if (weightMetric) {
      const kg = Number.parseFloat(weightKgText);
      if (Number.isFinite(kg)) {
        setWeightLbText(String(kgToLb(kg)));
      }
    } else if (answers.weightKg > 0) {
      setWeightKgText(String(answers.weightKg));
    }
    setWeightMetric(!weightMetric);
  }

  function validateAbout(): boolean
  {
    const year = Number.parseInt(birthYearText, 10);
    if (!Number.isFinite(year) || year < THIS_YEAR - 120 || year > THIS_YEAR) {
      setAboutError(`Birth year should be between ${THIS_YEAR - 120} and ${THIS_YEAR}.`);
      return false;
    }
    if (!Number.isFinite(answers.heightCm) || answers.heightCm < 100 || answers.heightCm > 250) {
      setAboutError("Height should be between 100 and 250 cm.");
      return false;
    }
    if (!Number.isFinite(answers.weightKg) || answers.weightKg < 25 || answers.weightKg > 350) {
      setAboutError("Weight should be between 25 and 350 kg.");
      return false;
    }
    setAboutError(null);
    return true;
  }

  function goNext(): void
  {
    if (step === 3 && !validateAbout()) {
      return;
    }
    if (step === 4) {
      if (goal === "TRACK") {
        void finish(savePayload(answers, "TRACK", null, false), edit ? "back" : "home");
        return;
      }
      setStep(5);
      void loadSuggest(goal);
      return;
    }
    if (step < STEPS - 1) {
      setStep((s) => s + 1);
    }
  }

  function goBack(): void
  {
    // A save that lands after Back would navigate away from the step being changed.
    if (savingRef.current) {
      return;
    }
    if (step > 0) {
      setStep((s) => s - 1);
      suggestRequest.current += 1;
      setSuggest(null);
      setSuggestLoading(false);
      setSuggestError(null);
      setSaveError(null);
    }
  }

  const goalOptions = useMemo(
    () => suggest?.options.filter((o) => o.goal === goal) ?? [],
    [suggest, goal],
  );

  const selectedOption: TargetOption | null = useMemo(() => {
    if (goal === "KEEP") {
      return goalOptions.find((o) => o.goal === "KEEP") ?? null;
    }
    if (goal === "LOSE" || goal === "GAIN") {
      return goalOptions.find((o) => o.pace === pace) ?? goalOptions[0] ?? null;
    }
    return null;
  }, [goal, goalOptions, pace]);

  const allowedLosePaces = useMemo(
    () => new Set(goalOptions.filter((o) => o.goal === "LOSE").map((o) => o.pace)),
    [goalOptions],
  );

  const allowedGainPaces = useMemo(
    () => new Set(goalOptions.filter((o) => o.goal === "GAIN").map((o) => o.pace)),
    [goalOptions],
  );

  async function switchGoalOnStep(next: Goal): Promise<void>
  {
    setGoal(next);
    if (next === "TRACK") {
      void finish(savePayload(answers, "TRACK", null, false), edit ? "back" : "home");
      return;
    }
    setStep(5);
    await loadSuggest(next);
  }

  async function saveWithTarget(applyTarget: boolean, nav: "home" | "back" | "settings"): Promise<void>
  {
    const pce = goal === "KEEP" ? null : pace;
    await finish(savePayload(answers, goal, pce, applyTarget), nav);
  }

  async function saveClinicianTarget(): Promise<void>
  {
    const kcal = Number.parseInt(clinicianKcalText, 10);
    if (!Number.isFinite(kcal) || kcal < 800 || kcal > 6000) {
      setSaveError("Pick a number between 800 and 6,000.");
      return;
    }
    await finish(
      // The target's setByClinician flag stops suggestions; don't invent a screening answer.
      { ...answers, goal, pace: null, applyTarget: false },
      edit ? "back" : "home",
      kcal,
    );
  }

  if (prefillLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: p.ground }}>
        <View style={[styles.top, { marginTop: insets.top }]}>
          <View style={styles.side}>
            <IconButton name="back" label="Back" onPress={() => router.back()} testID="onboarding-back" />
          </View>
        </View>
        <View style={styles.centered}>
          <ActivityIndicator color={p.accent} />
        </View>
      </View>
    );
  }

  function leaveStepZero(): void
  {
    if (edit) {
      router.back();
    } else {
      setTour(true);
    }
  }

  if (tour) {
    return <Tour onDone={() => setTour(false)} />;
  }

  const fieldText = [fieldInput, { color: p.ink }];
  const hint = p.inkMuted;
  const loseBlocked = goal === "LOSE" && suggest != null && !suggest.none
    && !suggest.options.some((o) => o.goal === "LOSE");
  const paces = goal === "LOSE" ? LOSE_PACE : goal === "GAIN" ? GAIN_PACE : [];
  const allowed = goal === "LOSE" ? allowedLosePaces : allowedGainPaces;

  // One primary action at the bottom, always in the same place.
  let footer: React.ReactNode = null;
  if (step < 5) {
    const label = step === 4 ? (goal === "TRACK" ? "Start snapping" : "See my number") : "Continue";
    footer = (
      <Button label={label} onPress={goNext} loading={saving && goal === "TRACK"} testID="onboarding-continue" />
    );
  } else if (suggestLoading || suggestError || loseBlocked) {
    footer = null;
  } else if (suggest?.none === "NO_AUTO_TARGET") {
    footer = (
      <>
        <Button
          label="Save it, my doctor or dietitian set it"
          onPress={() => void saveClinicianTarget()}
          loading={saving}
          testID="save-clinician-target"
        />
        <Button
          label="Just track"
          kind="ghost"
          disabled={saving}
          onPress={() => void switchGoalOnStep("TRACK")}
          testID="no-auto-track"
        />
      </>
    );
  } else if (suggest?.none === "UNDER_19") {
    footer = (
      <Button label="Just track" onPress={() => void switchGoalOnStep("TRACK")} loading={saving} testID="under-19-track" />
    );
  } else if (selectedOption) {
    footer = (
      <>
        <Button
          label={edit ? "Use this number" : "Start snapping"}
          onPress={() => void saveWithTarget(true, edit ? "back" : "home")}
          loading={saving}
          testID="use-suggested"
        />
        <Button
          label="I'll set my own"
          kind="ghost"
          disabled={saving}
          onPress={() => void saveWithTarget(false, edit ? "back" : "settings")}
          testID="set-own"
        />
      </>
    );
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: p.ground }}
      // Edge-to-edge Android doesn't shrink the window for the keyboard, so pad there
      // too. The padding is measured against this view's frame, so it can't double up.
      behavior="padding"
    >
      <View style={[styles.top, { marginTop: insets.top }]}>
        <View style={styles.side}>
          <IconButton
            name="back"
            label={step > 0 ? "Back" : edit ? "Close" : "Back to the pictures"}
            onPress={step > 0 ? goBack : leaveStepZero}
            testID="onboarding-back"
          />
        </View>
        <Dots
          count={STEPS}
          index={step}
          accessibilityLabel={`Step ${step + 1} of ${STEPS}`}
          testID="onboarding-step"
        />
        <View style={[styles.side, { alignItems: "flex-end" }]}>
          {!edit && step !== 5 ? (
            <PressScale
              onPress={() => void skipForNow()}
              accessibilityLabel="Skip for now"
              testID="onboarding-skip"
              style={styles.skip}
            >
              <T variant="label" muted>Skip</T>
            </PressScale>
          ) : null}
        </View>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scroll}
      >
        <Animated.View key={step} entering={reduced ? undefined : ENTER} style={{ gap: space(5) }}>
          {step === 0 ? (
            <>
              <Heading title="What’s the goal?" body="Change it any time." />
              <TileRow columns={2}>
                {GOALS.map((g) => (
                  <Tile
                    key={g.value}
                    big
                    align="start"
                    art={g.art}
                    label={g.label}
                    sub={g.subtitle}
                    accessibilityLabel={g.spoken}
                    selected={goal === g.value}
                    onPress={() => setGoal(g.value)}
                    testID={`goal-${g.value}`}
                  />
                ))}
              </TileRow>
              {edit ? (
                <PressScale
                  onPress={() => setTour(true)}
                  accessibilityLabel="Replay the intro"
                  testID="onboarding-replay-intro"
                  style={styles.replay}
                >
                  <T variant="label" color={p.accent}>Replay intro</T>
                </PressScale>
              ) : null}
            </>
          ) : null}

          {step === 1 ? (
            <>
              <Heading title="Do any of these apply?" body="If one does, your doctor’s number beats ours." />
              <View style={{ gap: space(2) }}>
                {SCREENING.map((label, i) => (
                  <CheckRow
                    key={label}
                    label={label}
                    checked={screening[i]}
                    onPress={() => toggleScreening(i)}
                    testID={`screen-${i}`}
                  />
                ))}
                {showStored ? (
                  <CheckRow
                    label="One of these applies"
                    checked={screenStored}
                    onPress={toggleStored}
                    testID="screen-stored"
                  />
                ) : null}
                <CheckRow label="None of these" checked={screenNone} onPress={selectNone} testID="screen-none" />
              </View>
              <T variant="small" muted style={styles.help}>
                This only decides whether we suggest a number. We don&apos;t save which one.
              </T>
            </>
          ) : null}

          {step === 2 ? (
            <>
              <Heading title="Which formula fits?" body="Daily burn is worked out a little differently for each." />
              <TileRow>
                <Tile label="Female" selected={sex === "FEMALE"} onPress={() => setSex("FEMALE")} testID="sex-female" />
                <Tile label="Male" selected={sex === "MALE"} onPress={() => setSex("MALE")} testID="sex-male" />
                <Tile
                  label="Average"
                  accessibilityLabel="Use the average"
                  selected={sex === "AVERAGE"}
                  onPress={() => setSex("AVERAGE")}
                  testID="sex-average"
                />
              </TileRow>
              {sex === "AVERAGE" ? (
                <T variant="small" muted style={styles.help}>
                  Averages both. Not tested on its own, so pick it if neither fits you.
                </T>
              ) : null}
            </>
          ) : null}

          {step === 3 ? (
            <>
              <Heading title="About you" body="Your daily burn depends on these." />
              <View style={{ gap: space(2) }}>
                <Field label="Born">
                  <TextInput
                    value={birthYearText}
                    onChangeText={(v) => setBirthYearText(v.replace(/[^0-9]/g, "").slice(0, 4))}
                    keyboardType="number-pad"
                    placeholder="1990"
                    placeholderTextColor={hint}
                    style={fieldText}
                    testID="birth-year"
                    accessibilityLabel="Birth year"
                  />
                </Field>
                <Field
                  label="Height"
                  unit={{
                    text: heightMetric ? "cm" : "ft·in",
                    onPress: toggleHeightUnit,
                    label: heightMetric ? "Switch to feet and inches" : "Switch to centimeters",
                    testID: "height-unit-toggle",
                  }}
                >
                  {heightMetric ? (
                    <TextInput
                      value={heightCmText}
                      onChangeText={setHeightCmText}
                      keyboardType="decimal-pad"
                      placeholder="170"
                      placeholderTextColor={hint}
                      style={fieldText}
                      testID="height-cm"
                      accessibilityLabel="Height in centimeters"
                    />
                  ) : (
                    <>
                      <TextInput
                        value={heightFtText}
                        onChangeText={(v) => setHeightFtText(v.replace(/[^0-9]/g, ""))}
                        keyboardType="number-pad"
                        placeholder="5"
                        placeholderTextColor={hint}
                        style={[fieldText, styles.short]}
                        testID="height-ft"
                        accessibilityLabel="Height feet"
                      />
                      <T variant="small" muted style={styles.inlineUnit}>ft</T>
                      <TextInput
                        value={heightInText}
                        onChangeText={(v) => setHeightInText(v.replace(/[^0-9]/g, ""))}
                        keyboardType="number-pad"
                        placeholder="7"
                        placeholderTextColor={hint}
                        style={[fieldText, styles.short]}
                        testID="height-in"
                        accessibilityLabel="Height inches"
                      />
                      <T variant="small" muted style={styles.inlineUnit}>in</T>
                    </>
                  )}
                </Field>
                <Field
                  label="Weight"
                  unit={{
                    text: weightMetric ? "kg" : "lb",
                    onPress: toggleWeightUnit,
                    label: weightMetric ? "Switch to pounds" : "Switch to kilograms",
                    testID: "weight-unit-toggle",
                  }}
                >
                  {weightMetric ? (
                    <TextInput
                      value={weightKgText}
                      onChangeText={setWeightKgText}
                      keyboardType="decimal-pad"
                      placeholder="70"
                      placeholderTextColor={hint}
                      style={fieldText}
                      testID="weight-kg"
                      accessibilityLabel="Weight in kilograms"
                    />
                  ) : (
                    <TextInput
                      value={weightLbText}
                      onChangeText={setWeightLbText}
                      keyboardType="decimal-pad"
                      placeholder="154"
                      placeholderTextColor={hint}
                      style={fieldText}
                      testID="weight-lb"
                      accessibilityLabel="Weight in pounds"
                    />
                  )}
                </Field>
              </View>
              {aboutError ? <T variant="small" color={p.danger} style={styles.help}>{aboutError}</T> : null}
            </>
          ) : null}

          {step === 4 ? (
            <>
              <Heading title="Day to day" body="Most people are the first one. Pick the lowest that fits." />
              <View style={{ gap: space(2) }}>
                {MOVEMENT.map((m) => (
                  <Tile
                    key={m.level}
                    align="start"
                    label={m.title}
                    sub={m.body}
                    accessibilityLabel={`${m.title}. ${m.body}`}
                    selected={activity === m.level}
                    onPress={() => setActivity(m.level)}
                    testID={`activity-${m.level}`}
                    style={styles.moveTile}
                  />
                ))}
              </View>
              {saveError ? <T variant="small" color={p.danger} style={styles.help}>{saveError}</T> : null}
            </>
          ) : null}

          {step === 5 ? (
            <>
              {suggestLoading ? (
                <View style={styles.numberLoading}>
                  <ActivityIndicator color={p.accent} />
                </View>
              ) : suggestError ? (
                <>
                  <Heading title="That didn’t load" body={suggestError} />
                  <Button label="Try again" kind="soft" onPress={() => void loadSuggest(goal)} testID="suggest-retry" />
                </>
              ) : suggest?.none === "NO_AUTO_TARGET" ? (
                <>
                  <Heading
                    title="Use your own number"
                    body="We won’t suggest one for you. If a doctor or dietitian gave you one, put it here."
                  />
                  <Field label="Each day" unit={{ text: "kcal" }}>
                    <TextInput
                      value={clinicianKcalText}
                      onChangeText={(v) => setClinicianKcalText(v.replace(/[^0-9]/g, ""))}
                      keyboardType="number-pad"
                      maxLength={4}
                      placeholder="2000"
                      placeholderTextColor={hint}
                      style={fieldText}
                      testID="clinician-kcal"
                      accessibilityLabel="Daily calories"
                    />
                  </Field>
                </>
              ) : suggest?.none === "UNDER_19" ? (
                <Heading
                  title="Just tracking"
                  body="nomnom doesn’t suggest numbers under 19. You can still log everything."
                />
              ) : loseBlocked ? (
                <>
                  <Heading
                    title="Losing isn’t advised"
                    body="At your weight, we don’t suggest eating less. Pick another way in."
                  />
                  <View style={{ gap: space(2) }}>
                    <Tile big align="start" label="Keep" sub="Stay steady" accessibilityLabel="Keep my weight"
                      selected={false} onPress={() => void switchGoalOnStep("KEEP")} testID="switch-keep" />
                    <Tile big align="start" label="Gain" sub="Build up" accessibilityLabel="Gain weight"
                      selected={false} onPress={() => void switchGoalOnStep("GAIN")} testID="switch-gain" />
                    <Tile big align="start" label="Just track" sub="No number"
                      selected={false} onPress={() => void switchGoalOnStep("TRACK")} testID="switch-track" />
                  </View>
                </>
              ) : selectedOption ? (
                <>
                  <BigNumber kcal={selectedOption.targetKcal} />
                  <Heading
                    title="Your starting number"
                    body={selectedOption.floorApplied && selectedOption.kgPerWeek != null
                      ? `That’s the lowest we suggest, so you’ll lose more slowly, about ${selectedOption.kgPerWeek} kg a week.`
                      : "An estimate. Most people’s real number is within a couple of hundred of it, and logging shows yours."}
                  />
                  {paces.length > 0 ? (
                    <View style={{ gap: space(2.5) }}>
                      <TileRow>
                        {paces.map((pce) => {
                          const opt = goalOptions.find((o) => o.pace === pce.pace);
                          return (
                            <Tile
                              key={pce.pace}
                              label={pce.label}
                              disabled={!allowed.has(pce.pace) || !opt}
                              accessibilityLabel={opt
                                ? `${pce.label}, ${opt.targetKcal} kilocalories a day`
                                : `${pce.label}, not suggested for you`}
                              selected={pace === pce.pace}
                              onPress={() => setPace(pce.pace)}
                              testID={`pace-${pce.pace}`}
                            />
                          );
                        })}
                      </TileRow>
                      {goal === "LOSE" && selectedOption.kgPerWeek != null && !selectedOption.floorApplied ? (
                        <T variant="small" muted numeric style={styles.paceLine}>
                          {`About ${selectedOption.kgPerWeek} kg a week`}
                        </T>
                      ) : null}
                    </View>
                  ) : null}
                  <T variant="small" muted numeric style={styles.facts}>
                    {`${selectedOption.targetKj.toLocaleString()} kJ · about ${selectedOption.proteinG} g protein a day`}
                  </T>
                </>
              ) : null}
            </>
          ) : null}
          {step === 5 && saveError ? <T variant="small" color={p.danger} style={styles.help}>{saveError}</T> : null}
        </Animated.View>
      </ScrollView>

      {footer ? (
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom + space(4), space(8)) }]}>
          {footer}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const ENTER = FadeInDown.duration(380).easing(Easing.bezier(0.23, 1, 0.32, 1)).withInitialValues({
  transform: [{ translateY: 18 }],
});

function Heading({ title, body }: { title: string; body?: string })
{
  const p = usePalette();
  return (
    <View style={styles.heading}>
      <Text style={[styles.title, { color: p.ink }]} maxFontSizeMultiplier={1.3} accessibilityRole="header">{title}</Text>
      {body ? (
        <Text style={[styles.body, { color: p.inkMuted }]} maxFontSizeMultiplier={1.5}>{body}</Text>
      ) : null}
    </View>
  );
}

/** The number on its soft gold round, counting up as it lands. */
function BigNumber({ kcal }: { kcal: number })
{
  const p = usePalette();
  const reduced = useReducedMotion();
  const shown = useCount(kcal);
  const grow = useSharedValue(reduced ? 1 : 0.6);
  useEffect(() => {
    grow.set(withSpring(1, { damping: 14, stiffness: 160 }));
  }, [grow]);
  const round = useAnimatedStyle(() => ({ transform: [{ scale: grow.get() }], opacity: Math.min(1, grow.get() * 1.4 - 0.4) }));
  return (
    <View style={styles.numberStage}>
      <Animated.View style={[styles.round, { backgroundColor: p.goldSoft }, round]} />
      <Text style={[styles.pre, { color: p.inkMuted }]}>About</Text>
      <Text
        style={[styles.big, { color: p.ink }]}
        maxFontSizeMultiplier={1.2}
        testID="suggested-kcal"
        accessibilityLabel={`${kcal.toLocaleString()} kilocalories a day`}
      >
        {shown.toLocaleString()}
      </Text>
      <Text style={[styles.pre, { color: p.inkMuted, marginTop: space(2) }]}>kcal a day</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  top: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space(4),
  },
  side: { width: 64 },
  skip: { minWidth: 44, height: 44, paddingHorizontal: space(2), alignItems: "center", justifyContent: "center", borderRadius: 12 },
  scroll: { paddingHorizontal: space(6), paddingTop: space(3), paddingBottom: space(6) },
  heading: { alignItems: "center" },
  title: { fontFamily: font.display, fontSize: 32, lineHeight: 35, letterSpacing: -0.3, textAlign: "center" },
  body: { fontFamily: font.body, fontSize: 17, lineHeight: 24, textAlign: "center", marginTop: space(2.5), maxWidth: 300 },
  help: { marginTop: -space(2), paddingHorizontal: space(0.5) },
  short: { minWidth: 40 },
  inlineUnit: { fontFamily: font.bodyBold, marginRight: space(1) },
  moveTile: { minHeight: 64, paddingHorizontal: space(4) },
  numberLoading: { height: 280, alignItems: "center", justifyContent: "center" },
  numberStage: { height: 280, alignItems: "center", justifyContent: "center" },
  round: { position: "absolute", width: 260, height: 260, borderRadius: 130 },
  pre: { fontFamily: font.bodyBold, fontSize: 15 },
  big: { fontFamily: font.display, fontSize: 68, lineHeight: 74, letterSpacing: -1.2, fontVariant: ["tabular-nums"] },
  replay: { alignSelf: "center", minHeight: 44, paddingHorizontal: space(3), justifyContent: "center", borderRadius: 10 },
  paceLine: { textAlign: "center", fontFamily: font.bodyBold },
  facts: { textAlign: "center" },
  footer: { paddingHorizontal: space(6), paddingTop: space(3), gap: space(1) },
});
