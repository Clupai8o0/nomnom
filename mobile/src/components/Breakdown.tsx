/**
 * What's in the meal, one food per line, each with its calories. Tap a line
 * to fix its name or number, or to take it out; "Add a food" puts in one the
 * photo missed. The screen owns the total: changing a line moves the total by
 * exactly that line's change, so the rest of the estimate is left alone.
 */

import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import type { MealItem } from "../../../lib/contract";
import { Icon } from "./Icon";
import { PressScale, T } from "./ui";
import { font, radius, space, usePalette } from "@/lib/theme";

/** A line while it is being typed: the name may still be blank. */
export type DraftItem = { name: string; kcal: number };

export function itemsSum(items: readonly { kcal: number }[]): number
{
  return items.reduce((sum, item) => sum + item.kcal, 0);
}

/**
 * What gets sent: names trimmed, and a line left without a name keeps its
 * calories under a plain one rather than vanishing from the total.
 */
export function cleanItems(items: readonly DraftItem[]): MealItem[]
{
  return items
    .map((item) => ({ name: item.name.trim().slice(0, 60) || "Food", kcal: Math.min(5000, Math.max(0, Math.round(item.kcal))) }))
    .filter((item) => !(item.name === "Food" && item.kcal === 0))
    .slice(0, 12);
}

export function sameItems(a: readonly DraftItem[], b: readonly DraftItem[]): boolean
{
  return a.length === b.length && a.every((item, i) => item.name === b[i].name && item.kcal === b[i].kcal);
}

export function Breakdown({ items, onChange, disabled, testID = "breakdown" }: {
  items: readonly DraftItem[];
  onChange: (next: DraftItem[]) => void;
  disabled?: boolean;
  testID?: string;
})
{
  const p = usePalette();
  const [open, setOpen] = useState<number | null>(null);
  const editing = disabled ? null : open;

  function patch(index: number, change: Partial<DraftItem>): void
  {
    onChange(items.map((item, i) => (i === index ? { ...item, ...change } : item)));
  }

  function remove(index: number): void
  {
    setOpen(null);
    onChange(items.filter((_, i) => i !== index));
  }

  /** The list with the open line dropped if it was added and left empty. */
  function settled(): { list: DraftItem[]; dropped: number | null }
  {
    const item = editing === null ? undefined : items[editing];
    if (editing !== null && item && item.name.trim() === "" && item.kcal === 0) {
      return { list: items.filter((_, i) => i !== editing), dropped: editing };
    }
    return { list: [...items], dropped: null };
  }

  function close(): void
  {
    const { list, dropped } = settled();
    if (dropped !== null) {
      onChange(list);
    }
    setOpen(null);
  }

  function openLine(index: number): void
  {
    const { list, dropped } = settled();
    if (dropped !== null) {
      onChange(list);
    }
    setOpen(dropped !== null && dropped < index ? index - 1 : index);
  }

  function addLine(): void
  {
    const { list } = settled();
    onChange([...list, { name: "", kcal: 0 }]);
    setOpen(list.length);
  }

  return (
    <View style={{ marginTop: space(6) }} testID={testID}>
      <View style={styles.head}>
        <T variant="label">What’s in it</T>
        {items.length > 0 && !disabled ? <T variant="small" muted>Tap a food to fix it</T> : null}
      </View>
      <View style={{ gap: space(2), marginTop: space(3) }}>
        {items.map((item, index) => (editing === index ? (
          <View key={index} style={[styles.row, styles.editRow, { backgroundColor: p.sunk }]}>
            <TextInput
              autoFocus={item.name === ""}
              value={item.name}
              onChangeText={(name) => patch(index, { name })}
              placeholder="Food"
              placeholderTextColor={p.inkMuted}
              maxLength={60}
              returnKeyType="done"
              onSubmitEditing={close}
              style={[styles.nameInput, { color: p.ink, backgroundColor: p.surface }]}
              testID={`${testID}-name-${index}`}
            />
            <TextInput
              value={item.kcal === 0 ? "" : String(item.kcal)}
              onChangeText={(text) => {
                const digits = text.replace(/[^0-9]/g, "");
                patch(index, { kcal: digits === "" ? 0 : Math.min(5000, Number.parseInt(digits, 10)) });
              }}
              placeholder="kcal"
              placeholderTextColor={p.inkMuted}
              keyboardType="number-pad"
              maxLength={4}
              returnKeyType="done"
              onSubmitEditing={close}
              style={[styles.kcalInput, { color: p.ink, backgroundColor: p.surface }]}
              testID={`${testID}-kcal-${index}`}
            />
            <PressScale onPress={() => remove(index)} accessibilityLabel={`Remove ${item.name || "this food"}`} style={styles.tool} testID={`${testID}-remove-${index}`}>
              <Icon name="trash" size={20} color={p.danger} />
            </PressScale>
            <PressScale onPress={close} accessibilityLabel="Done" style={styles.tool} testID={`${testID}-done-${index}`}>
              <Icon name="check" size={20} color={p.accent} />
            </PressScale>
          </View>
        ) : (
          <PressScale
            key={index}
            onPress={() => openLine(index)}
            disabled={disabled}
            dim={false}
            haptic={false}
            accessibilityLabel={`${item.name || "Food"}, ${item.kcal} calories. Edit`}
            style={[styles.row, { backgroundColor: p.sunk }]}
            testID={`${testID}-row-${index}`}
          >
            <T variant="body" style={{ flex: 1 }} numberOfLines={2}>{item.name || "Food"}</T>
            <T variant="label" numeric>{item.kcal.toLocaleString()}</T>
            <T variant="small" muted style={{ marginLeft: space(1) }}>kcal</T>
          </PressScale>
        )))}
        {!disabled && items.length < 12 ? (
          <PressScale
            onPress={addLine}
            accessibilityLabel="Add a food"
            style={styles.add}
            testID={`${testID}-add`}
          >
            <Icon name="plus" size={18} color={p.accent} />
            <T variant="label" color={p.accent}>Add a food</T>
          </PressScale>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  row: {
    minHeight: 52,
    borderRadius: radius.row,
    paddingHorizontal: space(4),
    flexDirection: "row",
    alignItems: "center",
    gap: space(2),
  },
  editRow: { paddingHorizontal: space(2), paddingVertical: space(2) },
  nameInput: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.tag,
    paddingHorizontal: space(3),
    fontFamily: font.body,
    fontSize: 17,
  },
  kcalInput: {
    width: 76,
    minHeight: 44,
    borderRadius: radius.tag,
    paddingHorizontal: space(3),
    fontFamily: font.bodySemi,
    fontSize: 17,
    textAlign: "right",
  },
  tool: { width: 40, height: 44, alignItems: "center", justifyContent: "center" },
  add: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: space(2), alignSelf: "flex-start" },
});
