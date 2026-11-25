/**
 * Fix a logged meal: its name, its number, or remove it. What you answered
 * when you logged it is shown so you can see where the number came from.
 */

import { Image } from "expo-image";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { timeOf } from "@/components/MealRow";
import { Button, IconButton, T } from "@/components/ui";
import { ApiFailure, api } from "@/lib/api";
import { useHoldWhile } from "@/lib/hold";
import { dropMealPhoto, mealPhotoUri } from "@/lib/photos";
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
  const changed = (title.trim() !== meal.title && title.trim().length > 0) || (validKcal && kcal !== meal.kcal);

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
    const patch: { title?: string; kcal?: number } = {};
    if (title.trim() && title.trim() !== meal.title) {
      patch.title = title.trim();
    }
    if (validKcal && kcal !== meal.kcal) {
      patch.kcal = kcal;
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
            onChangeText={(value) => setKcalText(value.replace(/[^0-9]/g, ""))}
            keyboardType="number-pad"
            maxLength={5}
            style={[input, styles.kcalInput]}
            testID="edit-kcal"
          />
        </View>

        {meal.answers.length > 0 ? (
          <View style={{ gap: space(1), marginTop: space(2) }}>
            {meal.answers.map((answer) => (
              <T key={answer.question} variant="small" muted>
                {answer.question} <T variant="small">{answer.answer}</T>
              </T>
            ))}
          </View>
        ) : null}

        {problem ? <T variant="label" color={p.danger}>{problem}</T> : null}
      </ScrollView>

      <View style={{ paddingHorizontal: space(5), paddingBottom: insets.bottom + space(4), gap: space(2) }}>
        <Button label="Save" icon="check" onPress={save} disabled={!changed || busy !== null} loading={busy === "save"} testID="edit-save" />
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
});
