/**
 * Prove an email sign-up with the 6-digit code we mailed. docs/launch/email-code.md
 */

import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AppState,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, T } from "@/components/ui";
import { ApiFailure } from "@/lib/api";
import { confirmEmail, sendEmailCode } from "@/lib/launch";
import { leaveToSignIn } from "@/lib/session";
import { refreshMe, useAppState } from "@/lib/store";
import { font, radius, space, usePalette } from "@/lib/theme";

function continueAfter(from?: string): void
{
  if (from === "settings") {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/settings");
    }
    return;
  }
  router.replace("/");
}

export default function ConfirmEmailScreen()
{
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const { me } = useAppState();
  const email = me?.user.email ?? "";

  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  // Absolute deadline, so time spent in the mail app still counts down.
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const retryAfter = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const [sending, setSending] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const mounted = useRef(true);
  const confirmingRef = useRef(false);
  const sentOnMount = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (retryAfter <= 0) {
      return;
    }
    const timer = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(timer);
  }, [retryAfter, now]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        setNow(Date.now());
      }
    });
    return () => sub.remove();
  }, []);

  const finishSuccess = useCallback(async (): Promise<void> => {
    await refreshMe().catch(() => undefined);
    // Left the screen meanwhile (Back): navigating now would pop the wrong screen.
    if (!mounted.current) {
      return;
    }
    continueAfter(from);
  }, [from]);

  const requestCode = useCallback(async (): Promise<void> => {
    setSending(true);
    try {
      const sent = await sendEmailCode();
      if (!mounted.current) {
        return;
      }
      setNow(Date.now());
      setResendAt(Date.now() + sent.retryAfterSeconds * 1000);
      // A failed send stays on screen until one really goes.
      if (sent.sent) {
        setCode("");
        setProblem(null);
      }
      if (sent.verified) {
        await finishSuccess();
        return;
      }
    } catch (error) {
      if (!mounted.current) {
        return;
      }
      if (error instanceof ApiFailure && error.status === 401) {
        void leaveToSignIn();
        return;
      }
      if (error instanceof ApiFailure && error.status === 503) {
        // The server already started its one-minute wait.
        setNow(Date.now());
        setResendAt(Date.now() + 60_000);
      }
      if (error instanceof ApiFailure && error.status === 0) {
        setProblem(error.message);
      } else if (error instanceof Error) {
        setProblem(error.message);
      } else {
        setProblem("Couldn't send a code. Try again.");
      }
    } finally {
      if (mounted.current) {
        setSending(false);
      }
    }
  }, [finishSuccess]);

  useEffect(() => {
    if (sentOnMount.current) {
      return;
    }
    sentOnMount.current = true;
    void requestCode();
  }, [requestCode]);

  async function submit(digits: string): Promise<void>
  {
    if (confirmingRef.current || digits.length !== 6) {
      return;
    }
    confirmingRef.current = true;
    setConfirming(true);
    setProblem(null);
    try {
      await confirmEmail(digits);
      await finishSuccess();
    } catch (error) {
      confirmingRef.current = false;
      if (!mounted.current) {
        return;
      }
      // A lost reply keeps the digits so they can be sent again.
      if (!(error instanceof ApiFailure && error.status === 0)) {
        setCode("");
      }
      if (error instanceof ApiFailure && error.status === 401) {
        void leaveToSignIn();
        return;
      }
      if (error instanceof ApiFailure && error.status === 0) {
        setProblem(error.message);
      } else if (error instanceof Error) {
        setProblem(error.message);
      } else {
        setProblem("Couldn't check that code. Try again.");
      }
    } finally {
      if (mounted.current) {
        setConfirming(false);
      }
    }
  }

  function onCodeChange(raw: string): void
  {
    const digits = raw.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    if (problem) {
      setProblem(null);
    }
    if (digits.length === 6) {
      void submit(digits);
    }
  }

  const input = [styles.input, { backgroundColor: p.surface, color: p.ink, borderColor: p.sunk }];
  const busy = sending || confirming;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, backgroundColor: p.ground }}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.body,
          { paddingTop: insets.top + space(16), paddingBottom: insets.bottom + space(6) },
        ]}
      >
        <View style={{ gap: space(1.5), paddingTop: space(2) }}>
          <T variant="display" style={{ fontSize: 34, lineHeight: 38 }} testID="confirm-email-title">
            Confirm your email
          </T>
          <T variant="body" muted>
            {email
              ? `We sent a 6-digit code to ${email}`
              : "We sent a 6-digit code to your email"}
          </T>
        </View>

        <View style={{ gap: space(2), marginTop: space(8) }}>
          <T variant="small" muted>Code</T>
          <TextInput
            style={input}
            accessibilityLabel="6-digit code"
            placeholder="000000"
            placeholderTextColor={p.inkMuted}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete={Platform.OS === "android" ? "sms-otp" : "one-time-code"}
            value={code}
            onChangeText={onCodeChange}
            editable={!confirming}
            testID="confirm-email-code"
          />
        </View>

        {problem ? (
          <T variant="label" color={p.danger} style={{ marginTop: space(3) }} testID="confirm-email-error">
            {problem}
          </T>
        ) : null}

        <View style={{ flex: 1 }} />

        <Button
          label="Confirm"
          onPress={() => void submit(code)}
          loading={confirming}
          disabled={code.length !== 6 || confirming}
          testID="confirm-email-submit"
          style={{ marginTop: space(8) }}
        />
        <Button
          label={retryAfter > 0 ? `Send a new code (${retryAfter}s)` : "Send a new code"}
          kind="soft"
          onPress={() => void requestCode()}
          loading={sending}
          disabled={retryAfter > 0 || busy}
          testID="confirm-email-resend"
          style={{ marginTop: space(2) }}
        />
        <Button
          label="Later"
          kind="ghost"
          onPress={() => continueAfter(from)}
          disabled={confirming}
          testID="confirm-email-later"
          style={{ minHeight: 44 }}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  body: { flexGrow: 1, paddingHorizontal: space(6) },
  input: {
    minHeight: 54,
    borderRadius: radius.row,
    paddingHorizontal: space(4),
    fontFamily: font.bodySemi,
    fontSize: 17,
    letterSpacing: 6,
    borderWidth: 1.5,
  },
});