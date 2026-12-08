/**
 * Fix a logged meal: its name, its number, its breakdown, or remove it.
 * Fixing one food moves the total by that food's change. "Describe it" reads
 * the meal again with your words ("these are idlis"), using the photo kept on
 * the phone when there is one, and fills in the new guess for you to save.
 * What you answered when you logged it is shown so you can see where the
 * number came from.
 */

import { Image } from "expo-image";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { timeOf } from "@/components/MealRow";
import { Breakdown, cleanItems, itemsSum, sameItems, type DraftItem } from "@/components/Breakdown";
import { Button, IconButton, T } from "@/components/ui";
import { ApiFailure, api, type AnalyzeMealRequest } from "@/lib/api";
import type { UpdateMealRequest } from "../../../../lib/contract";
import { consentRoute, readAiConsent } from "@/lib/consent";
import { useHoldWhile } from "@/lib/hold";
import { dropMealPhoto, mealPhotoUri, prepareForUpload } from "@/lib/photos";
import { mealChanged, mealRemoved, refreshToday, useAppState } from "@/lib/store";
import { font, radius, space, usePalette } from "@/lib/theme";
import { leaveToSignIn } from "@/lib/session";

export default function EditMeal()
{
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { today } = useAppState();
  const meal = today?.meals.find((m) => m.id === id) ?? null;

  const [title, setTitle] = useState(meal?.title ?? "");
  const [kcalText, setKcalText] = useState(meal ? String(meal.kcal) : "");
  // Meals logged before the breakdown was stored have none; old cached data may lack the field.
  const [items, setItems] = useState<DraftItem[]>(() => meal?.items ?? []);
  const [answers, setAnswers] = useState<{ question: string; answer: string }[] | null>(null);
  const [note, setNote] = useState("");
  const [describing, setDescribing] = useState(false);
  const [reading, setReading] = useState(false);
  const [readProblem, setReadProblem] = useState<string | null>(null);
  const readSeq = useRef(0);
  const readBusy = useRef(false);
  /**
   * The last total you typed (or the stored one) and the breakdown's sum at
   * that moment. Item edits are measured from here, never from the clamped
   * field, so a clamp or a cleared box can't drift the total.
   */
  const anchor = useRef({ kcal: meal?.kcal ?? 0, sum: itemsSum(meal?.items ?? []) });
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const alive = useHoldWhile(busy !== null);

  if (!meal) {
    return (
      <View style={{ flex: 1, backgroundColor: p.ground, paddingTop: insets.top + space(3), paddingHorizontal: space(5) }}>
        <IconButton name="back" label="Back" onPress={() => router.back()} />
        <T variant="body" muted style={{ marginTop: space(6) }}>That meal isn’t in today’s log any more.</T>
      </View>
    );
  }

  const photo = mealPhotoUri(meal.id);
  const kcal = Number.parseInt(kcalText, 10);
  const validKcal = Number.isFinite(kcal) && kcal >= 0 && kcal <= 10_000;
  const storedItems = meal.items ?? [];
  const cleaned = cleanItems(items);
  const itemsChanged = !sameItems(cleaned, storedItems);
  const changed = (title.trim() !== meal.title && title.trim().length > 0) || (validKcal && kcal !== meal.kcal)
    || itemsChanged || answers !== null;

  /** A breakdown edit moves the total by the breakdown's net change since you last set the total. */
  function changeItems(next: DraftItem[]): void
  {
    setItems(next);
    const total = anchor.current.kcal + itemsSum(cleanItems(next)) - anchor.current.sum;
    setKcalText(String(Math.min(10_000, Math.max(0, total))));
  }

  function typeKcal(value: string): void
  {
    const digits = value.replace(/[^0-9]/g, "");
    setKcalText(digits);
    const typedKcal = Number.parseInt(digits, 10);
    if (Number.isFinite(typedKcal) && typedKcal <= 10_000) {
      anchor.current = { kcal: typedKcal, sum: itemsSum(cleaned) };
    }
  }

  async function readAgain(): Promise<void>
  {
    const trimmed = note.trim();
    // The ref, not state, stops a second tap that lands before the re-render.
    if (!trimmed || readBusy.current || busy !== null) {
      return;
    }
    readBusy.current = true;
    try {
      await readOnce(trimmed);
    } finally {
      readBusy.current = false;
    }
  }

  async function readOnce(trimmed: string): Promise<void>
  {
    const consent = await readAiConsent();
    if (consent === null) {
      router.push(consentRoute({ pathname: `/edit/${meal!.id}` }));
      return;
    }
    if (consent === "denied") {
      setReadProblem("Reading is off. Turn it on in Settings, or fix the foods by hand.");
      return;
    }
    const mine = ++readSeq.current;
    setReading(true);
    setReadProblem(null);
    try {
      const req: AnalyzeMealRequest = photo ? { ...(await prepareForUpload(photo)).input, note: trimmed } : { note: trimmed };
      const draft = await api.analyzeMeal(req);
      if (mine !== readSeq.current) {
        return;
      }
      if (!draft.isFood) {
        setReadProblem("That doesn’t sound like food. Try different words.");
        return;
      }
      // The new guess as pictured: each question at its "as pictured" answer, ready to save or tweak.
      setTitle(draft.title);
      setItems(draft.items);
      setKcalText(String(draft.estimateKcal));
      anchor.current = { kcal: draft.estimateKcal, sum: itemsSum(cleanItems(draft.items)) };
      // Cut to what the update accepts, so a long model label can't make Save fail.
      setAnswers(draft.questions
        .map((q) => ({ question: q.text.trim().slice(0, 200), answer: (q.options[q.defaultIndex]?.label ?? "").trim().slice(0, 60) }))
        .filter((a) => a.question !== "" && a.answer !== "")
        .slice(0, 3));
      setDescribing(false);
      setNote("");
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 401) {
        void leaveToSignIn();
        return;
      }
      if (mine === readSeq.current) {
        setReadProblem(error instanceof Error ? error.message : "Couldn’t read that.");
      }
    } finally {
      if (mine === readSeq.current) {
        setReading(false);
      }
    }
  }

  async function run(kind: "save" | "delete", action: () => Promise<unknown>): Promise<void>
  {
    setBusy(kind);
    setProblem(null);
    try {
      await action();
      void refreshToday().catch(() => undefined);
      if (alive.current) {
        router.back();
      }
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 401) {
        void leaveToSignIn();
        return;
      }
      setProblem(error instanceof Error ? error.message : "Couldn't save that.");
      setBusy(null);
    }
  }

  function save(): void
  {
    if (!meal) {
      return;
    }
    const patch: UpdateMealRequest = {};
    if (title.trim() && title.trim() !== meal.title) {
      patch.title = title.trim();
    }
    if (validKcal && kcal !== meal.kcal) {
      patch.kcal = kcal;
    }
    if (itemsChanged) {
      patch.items = cleaned;
      // The total on screen already carries the breakdown's change; send it so the server can't drift from it.
      if (validKcal) {
        patch.kcal = kcal;
      }
    }
    if (answers !== null) {
      patch.answers = answers;
    }
    void run("save", async () => mealChanged(await api.updateMeal(meal.id, patch)));
  }

  function remove(): void
  {
    if (!meal) {
      return;
    }
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    void run("delete", async () => {
      await api.deleteMeal(meal.id);
      mealRemoved(meal.id);
      dropMealPhoto(meal.id);
    });
  }

  const input = [styles.input, { backgroundColor: p.sunk, color: p.ink }];

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: p.ground }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: insets.top + space(3), paddingHorizontal: space(5), paddingBottom: space(8), gap: space(4) }}
      >
        <Stack.Screen options={{ gestureEnabled: busy === null }} />
        <View style={styles.header}>
          <IconButton name="back" label="Back" onPress={() => busy === null && router.back()} testID="edit-back" />
          <T variant="label" muted numeric>{timeOf(meal.occurredAt)}</T>
          <View style={{ width: 44 }} />
        </View>

        {photo ? (
          <Image source={{ uri: photo }} style={[styles.photo, { backgroundColor: p.sunk }]} contentFit="cover" />
        ) : null}

        <View style={{ gap: space(2) }}>
          <T variant="small" muted>Name</T>
          <TextInput value={title} onChangeText={setTitle} maxLength={120} style={[input, styles.titleInput]} testID="edit-title" />
        </View>

        <View style={{ gap: space(2) }}>
          <T variant="small" muted>Calories</T>
          <TextInput
            value={kcalText}
            onChangeText={typeKcal}
            keyboardType="number-pad"
            maxLength={5}
            style={[input, styles.kcalInput]}
            testID="edit-kcal"
          />
        </View>

        <Breakdown items={items} onChange={changeItems} disabled={busy !== null || reading} testID="edit-items" />

        {describing ? (
          <View style={{ gap: space(3), marginTop: space(2) }}>
            <TextInput
              autoFocus
              value={note}
              onChangeText={setNote}
              placeholder="e.g. these are idlis, 3 of them, with sambar"
              placeholderTextColor={p.inkMuted}
              multiline
              maxLength={500}
              editable={!reading && busy === null}
              style={[styles.noteInput, { backgroundColor: p.sunk, color: p.ink }]}
              testID="edit-note"
            />
            {readProblem ? <T variant="label" color={p.danger}>{readProblem}</T> : null}
            <Button
              label="Estimate again"
              onPress={() => void readAgain()}
              loading={reading}
              disabled={reading || busy !== null || !note.trim()}
              testID="edit-note-go"
            />
          </View>
        ) : (
          <Button
            label="Not right? Describe it"
            kind="soft"
            icon="sparkle"
            onPress={() => setDescribing(true)}
            disabled={busy !== null}
            style={{ alignSelf: "flex-start", minHeight: 48, marginTop: space(2) }}
            testID="edit-describe"
          />
        )}

        {(answers ?? meal.answers).length > 0 ? (
          <View style={{ gap: space(1), marginTop: space(2) }}>
            {(answers ?? meal.answers).map((answer) => (
              <T key={answer.question} variant="small" muted>
                {answer.question} <T variant="small">{answer.answer}</T>
              </T>
            ))}
          </View>
        ) : null}

        {problem ? <T variant="label" color={p.danger}>{problem}</T> : null}
      </ScrollView>

      <View style={{ paddingHorizontal: space(5), paddingBottom: insets.bottom + space(4), gap: space(2) }}>
        <Button label="Save" icon="check" onPress={save} disabled={!changed || busy !== null || reading} loading={busy === "save"} testID="edit-save" />
        <Button
          label={confirmDelete ? "Tap again to remove" : "Remove meal"}
          kind="danger"
          icon="trash"
          onPress={remove}
          loading={busy === "delete"}
          disabled={busy === "save"}
          testID="edit-delete"
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  photo: { width: "100%", aspectRatio: 4 / 3, borderRadius: radius.card },
  input: { minHeight: 56, borderRadius: radius.row, paddingHorizontal: space(4) },
  titleInput: { fontFamily: font.bodySemi, fontSize: 17 },
  kcalInput: { fontFamily: font.display, fontSize: 28, width: 160 },
  noteInput: {
    borderRadius: radius.row,
    padding: space(4),
    fontFamily: font.body,
    fontSize: 17,
    minHeight: 96,
    textAlignVertical: "top",
  },
});
