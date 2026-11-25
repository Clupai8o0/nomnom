/**
 * Sign in or create an account. The session lasts 90 days in the keychain.
 */

import { router } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useRef, useState, type ComponentRef, type ReactNode } from "react";
import * as WebBrowser from "expo-web-browser";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppTile, GoogleG } from "@/components/Icon";
import { Button, PressScale, T } from "@/components/ui";
import { authClient } from "@/lib/auth";
import { apiBase } from "@/lib/config";
import { refreshMe, signedOut } from "@/lib/store";
import { font, radius, space, usePalette, useScheme } from "@/lib/theme";

type Mode = "sign-in" | "sign-up";

function nameFromEmail(email: string): string
{
  const at = email.indexOf("@");
  return (at > 0 ? email.slice(0, at) : email).trim();
}

export default function SignIn()
{
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const dark = useScheme() === "dark";
  const [mode, setMode] = useState<Mode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

  const signup = mode === "sign-up";
  const need = Math.max(0, 12 - password.length);
  const signupReady = signup && email.trim().length > 0 && password.length >= 12;

  async function landed(): Promise<void>
  {
    await SecureStore.deleteItemAsync("nomnom_onboarding_skipped").catch(() => undefined);
    signedOut();
    await refreshMe().catch(() => undefined);
    router.replace("/");
  }

  async function google(): Promise<void>
  {
    if (busy || googleBusy) {
      return;
    }
    setGoogleBusy(true);
    setProblem(null);
    try {
      const { error } = await authClient.signIn.social({ provider: "google", callbackURL: "/", errorCallbackURL: "/" });
      if (error) {
        setProblem(error.status === 404 ? "Google sign-in isn't switched on yet." : (error.message ?? "Couldn't start Google sign-in."));
        return;
      }
      const { data } = await authClient.getSession();
      if (!data) {
        setProblem("Google sign-in didn't finish.");
        return;
      }
      await landed();
    } catch {
      setProblem("Can't reach nomnom. Check your connection.");
    } finally {
      setGoogleBusy(false);
    }
  }

  async function submitSignIn(): Promise<void>
  {
    if (busy || googleBusy) {
      return;
    }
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
      await landed();
    } catch {
      setProblem("Can't reach nomnom. Check your connection.");
    } finally {
      setBusy(false);
    }
  }

  async function submitSignUp(): Promise<void>
  {
    if (busy || googleBusy || !signupReady) {
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const trimmed = email.trim();
      const { error } = await authClient.signUp.email({
        email: trimmed,
        password,
        name: nameFromEmail(trimmed),
      });
      if (error) {
        const msg = error.message ?? "Couldn't create your account.";
        if (msg.toLowerCase().includes("exist") || (error.code ?? "").includes("ALREADY_EXISTS")) {
          setProblem("That email already has an account. Sign in instead.");
        } else {
          setProblem(msg);
        }
        return;
      }
      await SecureStore.deleteItemAsync("nomnom_onboarding_skipped").catch(() => undefined);
      signedOut();
      const me = await refreshMe().catch(() => null);
      // Skip the code only when the server says so; a failed /me still offers it.
      if (me === null || me.confirmEmail) {
        router.replace("/confirm-email");
      } else {
        router.replace("/");
      }
    } catch {
      setProblem("Can't reach nomnom. Check your connection.");
    } finally {
      setBusy(false);
    }
  }

  const input = [styles.input, { backgroundColor: p.surface, color: p.ink, borderColor: p.sunk }];

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, backgroundColor: p.ground }}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.body, { paddingTop: insets.top + space(16), paddingBottom: insets.bottom + space(6) }]}
      >
        {signup ? (
          <View style={{ gap: space(1.5), paddingTop: space(2) }}>
            <T variant="display" style={{ fontSize: 34, lineHeight: 38 }} testID="signup-title">Make your account</T>
            <T variant="body" muted>So your streak follows you to a new phone.</T>
          </View>
        ) : (
          <>
            <AppTile size={64} />
            <T variant="display" style={{ marginTop: space(6) }}>nomnom</T>
            <T variant="body" muted style={{ marginTop: space(1) }}>Snap it. Log it. Keep the streak.</T>
          </>
        )}

        {signup ? (
          <View style={{ gap: space(2.5), marginTop: space(8) }}>
            <BrandButton
              label="Continue with Google"
              fill={dark ? "#131314" : "#F2F2F2"}
              ink={dark ? "#E3E3E3" : "#1F1F1F"}
              stroke={dark ? "#8E918F" : undefined}
              logo={<GoogleG />}
              loading={googleBusy}
              onPress={() => void google()}
              testID="signup-google"
            />
            <T variant="small" muted style={{ textAlign: "center", marginTop: space(1) }}>or with email</T>
          </View>
        ) : null}

        <View style={{ gap: space(2), marginTop: signup ? space(4) : space(10) }}>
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
            testID={signup ? "signup-email" : "email"}
          />
          <T variant="small" muted style={{ marginTop: space(2) }}>Password</T>
          <View style={[input, styles.passwordRow]}>
            <TextInput
              ref={passwordRef}
              style={[styles.passwordField, { color: p.ink }]}
              accessibilityLabel="Password"
              placeholderTextColor={p.inkMuted}
              secureTextEntry={!showPassword}
              autoComplete={signup ? "new-password" : "current-password"}
              textContentType={signup ? "newPassword" : "password"}
              returnKeyType="go"
              value={password}
              onChangeText={setPassword}
              onSubmitEditing={() => void (signup ? submitSignUp() : submitSignIn())}
              testID={signup ? "signup-password" : "password"}
            />
            {signup ? (
              <Pressable
                onPress={() => setShowPassword((on) => !on)}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? "Hide password" : "Show password"}
                hitSlop={14}
                testID="signup-show-password"
              >
                <T variant="label" color={p.accent}>{showPassword ? "Hide" : "Show"}</T>
              </Pressable>
            ) : null}
          </View>
          {signup ? (
            <T variant="small" muted numeric testID="signup-password-hint">
              {password.length >= 12 ? "At least 12 characters." : `At least 12 characters. ${need} to go.`}
            </T>
          ) : (
            <Pressable
              onPress={() => void WebBrowser.openBrowserAsync(`${apiBase}/forgot-password`)}
              accessibilityRole="button"
              testID="signin-forgot"
              style={{ alignSelf: "flex-start", minHeight: 44, justifyContent: "center", marginTop: space(1) }}
            >
              <T variant="label" color={p.accent}>Forgot password?</T>
            </Pressable>
          )}
        </View>

        {problem ? <T variant="label" color={p.danger} style={{ marginTop: space(3) }} testID="signup-error">{problem}</T> : null}

        <View style={{ flex: 1 }} />
        {signup ? (
          <>
            <Button
              label="Create account"
              onPress={() => void submitSignUp()}
              loading={busy}
              disabled={!signupReady}
              testID="signup-submit"
              style={{ marginTop: space(8) }}
            />
            <Button
              label="I already have one"
              kind="ghost"
              onPress={() => {
                setMode("sign-in");
                setShowPassword(false);
                setProblem(null);
              }}
              testID="signup-have-account"
              style={{ minHeight: 44 }}
            />
          </>
        ) : (
          <>
            <Button label="Sign in" onPress={() => void submitSignIn()} loading={busy} testID="sign-in" style={{ marginTop: space(8) }} />
            <BrandButton
              label="Continue with Google"
              fill={dark ? "#131314" : "#F2F2F2"}
              ink={dark ? "#E3E3E3" : "#1F1F1F"}
              stroke={dark ? "#8E918F" : undefined}
              logo={<GoogleG />}
              loading={googleBusy}
              onPress={() => void google()}
              testID="google"
            />
            <Button
              label="Create an account"
              kind="ghost"
              onPress={() => {
                setMode("sign-up");
                setProblem(null);
              }}
              testID="signup-open"
              style={{ minHeight: 44 }}
            />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** A sign-in button in another company's colours, shaped like ours. */
function BrandButton({ label, fill, ink, stroke, logo, loading, onPress, testID }: {
  label: string;
  fill: string;
  ink: string;
  stroke?: string;
  logo: ReactNode;
  loading: boolean;
  onPress: () => void;
  testID: string;
})
{
  return (
    <PressScale
      testID={testID}
      accessibilityLabel={label}
      onPress={onPress}
      disabled={loading}
      dim={false}
      style={[styles.brand, { backgroundColor: fill }, stroke ? { borderWidth: 1, borderColor: stroke } : null]}
    >
      {loading ? (
        <ActivityIndicator color={ink} />
      ) : (
        <View style={styles.brandInner}>
          {logo}
          <T variant="label" color={ink} style={{ fontSize: 17 }}>{label}</T>
        </View>
      )}
    </PressScale>
  );
}

const styles = StyleSheet.create({
  brand: {
    minHeight: 56,
    borderRadius: radius.chip,
    paddingHorizontal: space(6),
    alignItems: "center",
    justifyContent: "center",
  },
  brandInner: { flexDirection: "row", alignItems: "center", gap: space(3) },
  body: { flexGrow: 1, paddingHorizontal: space(6) },
  input: {
    minHeight: 54,
    borderRadius: radius.row,
    paddingHorizontal: space(4),
    fontFamily: font.bodySemi,
    fontSize: 17,
    borderWidth: 1.5,
  },
  passwordRow: { flexDirection: "row", alignItems: "center", paddingRight: space(3) },
  passwordField: { flex: 1, minHeight: 54, fontFamily: font.bodySemi, fontSize: 17 },
});