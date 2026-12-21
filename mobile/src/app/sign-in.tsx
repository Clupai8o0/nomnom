/**
 * Sign in or create an account. The session lasts 90 days in the keychain.
 */

import { router } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useRef, useState, type ComponentRef, type ReactNode } from "react";
import * as WebBrowser from "expo-web-browser";
import { ActivityIndicator, Image, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { GoogleG } from "@/components/Icon";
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
  const window = useWindowDimensions();
  // The wordmark spans most of the art block: about 0.62 em per glyph in Fredoka.
  const dark = useScheme() === "dark";
  const [mode, setMode] = useState<Mode>("sign-in");
  const signup = mode === "sign-up";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

  const need = Math.max(0, 12 - password.length);
  // The square print is anchored to the bottom, so a short block crops its top.
  // A bitten lemon hangs off the top edge, wider than the screen and nudged left so the bite stays in view.
  const lemonWidth = Math.round(window.width * 1.2);
  const lemonHeight = Math.round(lemonWidth * LEMON_ASPECT);
  // Only the bottom half of the lemon shows; the rest hangs off the top edge.
  const artHeight = signup ? Math.min(Math.round(lemonHeight / 2), Math.round(window.height * 0.22)) : Math.round(lemonHeight / 2);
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
      behavior="padding"
      style={{ flex: 1, backgroundColor: p.ground }}
    >
      {/* The dark green lemon fills the top edge in both themes, so status bar icons stay light. */}
      <StatusBar style="light" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + space(6) }]}
      >
        <View style={[styles.art, { height: artHeight }]}>
          {/* Sized by hand, not absoluteFill: Android drew a fill at about twice the block's width. */}
          <Image
            source={require("../../assets/sign-in/lemon.png")}
            style={{
              position: "absolute",
              bottom: 0,
              left: Math.round((window.width - lemonWidth) / 2 - window.width * 0.05),
              width: lemonWidth,
              height: lemonHeight,
            }}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            accessible={false}
          />
        </View>

        <View style={styles.body}>
          {signup ? (
            <View style={{ gap: space(3), paddingTop: space(4) }}>
              <T variant="display" style={styles.title} testID="signup-title">Make your account</T>
              <T variant="body" muted>So your streak follows you to a new phone.</T>
            </View>
          ) : (
            <View style={{ alignItems: "center", gap: space(1) }}>
              <T variant="display" style={styles.wordmark}>nomnom</T>
              <T variant="body" muted>Snap it. Log it. Keep the streak.</T>
            </View>
          )}

          {signup ? (
            <View style={{ gap: space(2.5), marginTop: space(6) }}>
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

          <View style={{ gap: space(2), marginTop: signup ? space(4) : space(8) }}>
            <T variant="small" muted>Email</T>
            <TextInput
              style={input}
              accessibilityLabel="Email"
              importantForAutofill="yes"
              placeholder="you@example.com"
              placeholderTextColor={p.inkMuted}
              autoCapitalize="none"
              // Android password managers fill logins into a username field; iOS reads textContentType.
              autoComplete={signup ? "email" : "username"}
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
                importantForAutofill="yes"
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
                style={{ alignSelf: "flex-start", minHeight: 44, justifyContent: "center" }}
              >
                <T variant="label" color={p.accent}>Forgot password?</T>
              </Pressable>
            )}
          </View>

          {problem ? <T variant="label" color={p.danger} style={{ marginTop: space(3) }} testID="signup-error">{problem}</T> : null}

          <View style={{ flex: 1, minHeight: space(8) }} />
          {signup ? (
            <View style={{ gap: space(3) }}>
              <Button
                label="Create account"
                onPress={() => void submitSignUp()}
                loading={busy}
                disabled={!signupReady}
                testID="signup-submit"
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
            </View>
          ) : (
            <View style={{ gap: space(3) }}>
              <Button
                label="Sign in"
                onPress={() => void submitSignIn()}
                loading={busy}
                testID="sign-in"
              />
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
            </View>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** The art block: tall on sign-in, a short strip on sign-up so the form fits. */
function artHeightFor(screen: number, signup: boolean, top: number): number
{
  return Math.round(screen * (signup ? 0.2 : 0.42)) + top;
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

/** Height over width of assets/sign-in/lemon.png. */
const LEMON_ASPECT = 870 / 900;

const styles = StyleSheet.create({
  brand: {
    minHeight: 56,
    borderRadius: radius.chip,
    paddingHorizontal: space(6),
    alignItems: "center",
    justifyContent: "center",
  },
  brandInner: { flexDirection: "row", alignItems: "center", gap: space(3) },
  scroll: { flexGrow: 1 },
  art: { width: "100%", overflow: "hidden" },
  wordmark: { fontSize: 60, lineHeight: 66, letterSpacing: -1 },
  body: { flex: 1, paddingHorizontal: space(6), paddingTop: space(2) },
  title: { fontSize: 34, lineHeight: 38 },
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
