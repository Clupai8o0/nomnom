/**
 * Sign in once; the session lasts 90 days and lives in the keychain.
 * There is no sign-up: accounts are made on the server.
 */

import { router } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useRef, useState, type ComponentRef } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Mark } from "@/components/Icon";
import { Button, T } from "@/components/ui";
import { authClient } from "@/lib/auth";
import { signedOut } from "@/lib/store";
import { font, radius, space, usePalette } from "@/lib/theme";

export default function SignIn()
{
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

  async function submit(): Promise<void>
  {
    if (!email.trim() || !password) {
      setProblem("Enter your email and password.");
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const { error } = await authClient.signIn.email({ email: email.trim(), password });
      if (error) {
        setProblem(error.status === 401 ? "That email and password don't match." : (error.message ?? "Couldn't sign in."));
        return;
      }
      // A new sign-in is a new session, however the last one ended (a 401
      // never ran sign-out): reset the first-run check and the skip choice.
      await SecureStore.deleteItemAsync("nomnom_onboarding_skipped").catch(() => undefined);
      signedOut();
      router.replace("/");
    } catch {
      setProblem("Can't reach nomnom. Check your connection.");
    } finally {
      setBusy(false);
    }
  }

  const input = [styles.input, { backgroundColor: p.sunk, color: p.ink }];

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, backgroundColor: p.ground }}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.body, { paddingTop: insets.top + space(16), paddingBottom: insets.bottom + space(6) }]}
      >
        <Mark size={64} color={p.accent} />
        <T variant="display" style={{ marginTop: space(6) }}>nomnom</T>
        <T variant="body" muted style={{ marginTop: space(1) }}>Snap it. Log it. Keep the streak.</T>

        <View style={{ gap: space(2), marginTop: space(10) }}>
          <T variant="small" muted>Email</T>
          <TextInput
            style={input}
            accessibilityLabel="Email"
            placeholder="you@example.com"
            placeholderTextColor={p.inkMuted}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            returnKeyType="next"
            value={email}
            onChangeText={setEmail}
            onSubmitEditing={() => passwordRef.current?.focus()}
            testID="email"
          />
          <T variant="small" muted style={{ marginTop: space(2) }}>Password</T>
          <TextInput
            ref={passwordRef}
            style={input}
            accessibilityLabel="Password"
            placeholderTextColor={p.inkMuted}
            secureTextEntry
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            value={password}
            onChangeText={setPassword}
            onSubmitEditing={() => void submit()}
            testID="password"
          />
        </View>

        {problem ? <T variant="label" color={p.danger} style={{ marginTop: space(3) }}>{problem}</T> : null}

        <View style={{ flex: 1 }} />
        <Button label="Sign in" onPress={() => void submit()} loading={busy} testID="sign-in" style={{ marginTop: space(8) }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  body: { flexGrow: 1, paddingHorizontal: space(6) },
  input: {
    minHeight: 56,
    borderRadius: radius.row,
    paddingHorizontal: space(4),
    fontFamily: font.bodySemi,
    fontSize: 17,
  },
});
