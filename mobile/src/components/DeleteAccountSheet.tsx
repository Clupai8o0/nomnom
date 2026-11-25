import { useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/Icon";
import { Button, T } from "@/components/ui";
import { ApiFailure } from "@/lib/api";
import { deleteAccount } from "@/lib/launch";
import { leaveToSignIn } from "@/lib/session";
import { font, radius, space, usePalette } from "@/lib/theme";

export function DeleteAccountSheet({ open, onClose }: { open: boolean; onClose: () => void })
{
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const ready = text === "DELETE";

  async function confirmDelete(): Promise<void>
  {
    if (!ready || busy) {
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await deleteAccount();
      onClose();
      await leaveToSignIn({ endServerSession: true });
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 401) {
        // Already deleted (a retry after a dropped reply) or signed out elsewhere.
        onClose();
        await leaveToSignIn();
        return;
      }
      setProblem(error instanceof ApiFailure ? error.message : "Couldn't delete your account.");
    } finally {
      setBusy(false);
    }
  }

  function keep(): void
  {
    // Once the delete is sent it finishes; closing now would hide its result.
    if (busy) {
      return;
    }
    setText("");
    setProblem(null);
    onClose();
  }

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={keep}>
      <Pressable style={[styles.scrim, { backgroundColor: p.scrim }]} onPress={keep} accessibilityRole="button" accessibilityLabel="Close" />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.dock}
        pointerEvents="box-none"
      >
      <View
        style={[
          styles.sheet,
          { backgroundColor: p.ground, paddingBottom: insets.bottom + space(6) },
        ]}
      >
        <View style={[styles.grab, { backgroundColor: p.sunk }]} />
        <T variant="title" style={{ fontSize: 26 }} testID="delete-title">Delete your account?</T>
        <View style={{ gap: space(2) }}>
          {["Every meal, weigh-in and target", "Your streak and level", "Waitlist spots"].map((line) => (
            <View key={line} style={styles.goneRow}>
              <Icon name="close" size={20} color={p.danger} />
              <T variant="body">{line}</T>
            </View>
          ))}
        </View>
        <T variant="small" muted>
          This can&apos;t be undone. A Plus subscription keeps billing until you cancel it in your App Store or Google Play account.
        </T>
        <View style={{ gap: space(1.5) }}>
          <T variant="label">Type DELETE to confirm</T>
          <TextInput
            value={text}
            onChangeText={setText}
            autoCapitalize="characters"
            autoCorrect={false}
            style={[styles.input, { backgroundColor: p.surface, color: p.ink, borderColor: p.sunk }]}
            testID="delete-confirm-field"
            accessibilityLabel="Type DELETE to confirm"
          />
        </View>
        {problem ? <T variant="small" color={p.danger}>{problem}</T> : null}
        <Button
          label="Delete for good"
          kind="danger"
          onPress={() => void confirmDelete()}
          loading={busy}
          disabled={!ready}
          testID="delete-confirm"
        />
        <Button label="Keep my account" kind="ghost" onPress={keep} disabled={busy} testID="delete-cancel" style={{ minHeight: 44 }} />
      </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { ...StyleSheet.absoluteFill },
  dock: { ...StyleSheet.absoluteFill, justifyContent: "flex-end" },
  sheet: {
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: space(5),
    paddingTop: space(3),
    gap: space(4),
  },
  grab: { width: 40, height: 5, borderRadius: 3, alignSelf: "center" },
  goneRow: { flexDirection: "row", alignItems: "center", gap: space(2.5) },
  input: {
    minHeight: 54,
    borderRadius: radius.row,
    paddingHorizontal: space(4),
    fontFamily: font.bodySemi,
    fontSize: 17,
    borderWidth: 1.5,
  },
});