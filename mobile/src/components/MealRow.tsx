import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import type { Meal } from "@/lib/api";
import { mealPhotoUri } from "@/lib/photos";
import { radius, space, usePalette } from "@/lib/theme";
import { Mark } from "./Icon";
import { PressScale, T } from "./ui";

export function timeOf(iso: string): string
{
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** `photoVersion` is only here so the row re-renders, and re-checks for its photo, after one is filed. */
export function MealRow({ meal, onPress }: { meal: Meal; photoVersion: number; onPress: () => void })
{
  const p = usePalette();
  const photo = mealPhotoUri(meal.id);
  return (
    <PressScale onPress={onPress} haptic={false} style={styles.row} accessibilityLabel={`${meal.title}, ${meal.kcal} calories`} testID={`meal-${meal.id}`}>
      {photo ? (
        <Image source={{ uri: photo }} style={styles.thumb} contentFit="cover" transition={150} />
      ) : (
        <View style={[styles.thumb, { backgroundColor: p.sunk, alignItems: "center", justifyContent: "center" }]}>
          <Mark size={22} color={p.inkMuted} />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <T variant="label" numberOfLines={1}>{meal.title}</T>
        <T variant="small" muted>{timeOf(meal.occurredAt)}</T>
      </View>
      <T variant="label" numeric>
        {meal.kcal.toLocaleString()}
        <T variant="small" muted> kcal</T>
      </T>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space(4), paddingVertical: space(2) },
  thumb: { width: 56, height: 56, borderRadius: radius.row },
});
