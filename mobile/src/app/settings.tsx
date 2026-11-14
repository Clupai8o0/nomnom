/**
 * Daily target (manual or from your profile), just-track mode, how the game works,
 * and sign out.
 */

import { router, useFocusEffect } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, ScrollView, StyleSheet, Switch, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Card, Chip, IconButton, PressScale, T } from "@/components/ui";
import { ApiFailure, api, type GlowupStatus, type Profile, type ProfileView, type Sex } from "@/lib/api";
import { authClient, forgetSession } from "@/lib/auth";
import { refreshToday, signedOut, useAppState } from "@/lib/store";
import { font, radius, setThemeChoice, space, type ThemeChoice, usePalette, useThemeChoice } from "@/lib/theme";

function targetFloor(sex: Sex | undefined): number
{
  if (sex === "FEMALE") {
    return 1200;
  }
  if (sex === "MALE") {
    return 1500;
  }
  return 1350;
}

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: "system", label: "Phone" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

function profileSaveBody(profile: Profile, patch: Partial<Profile> & { applyTarget: boolean })
{
  return { ...profile, ...patch };
}

export default function Settings()
{
  const p = usePalette();
  const theme = useThemeChoice();
  const insets = useSafeAreaInsets();
  const { today } = useAppState();
  const [text, setText] = useState(today?.targetKcal ? String(today.targetKcal) : "");
  const [profileView, setProfileView] = useState<ProfileView | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessageState] = useState<{ text: string; bad: boolean } | null>(null);
  const setMessage = useCallback((text: string | null, bad = true) => {
    setMessageState(text === null ? null : { text, bad });
  }, []);
  /** The kcal is frozen when the question opens, so "Yes" confirms what was asked about. */
  const [floorPrompt, setFloorPrompt] = useState<{ floor: number; kcal: number; teen: boolean } | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [glowup, setGlowup] = useState<GlowupStatus | null>(null);
  const [glowupCode, setGlowupCode] = useState("");
  const [glowupBusy, setGlowupBusy] = useState(false);
  const glowupStatusEpoch = useRef(0);
  const glowupStatusRefresh = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (glowupStatusRefresh.current != null) {
      clearTimeout(glowupStatusRefresh.current);
      glowupStatusRefresh.current = null;
    }
  }, []);
  // Typed text survives a refresh landing underneath it.
  const dirty = useRef(false);

  const profile = profileView?.profile ?? null;
  const suggestion = profileView?.suggestion ?? null;
  const tracking = profile?.goal === "TRACK";

  const kcal = Number.parseInt(text, 10);
  const valid = Number.isFinite(kcal) && kcal >= 800 && kcal <= 6000;
  const changed = valid && kcal !== today?.targetKcal;
  const showSuggestion = suggestion != null
    && suggestion.targetKcal !== today?.targetKcal
    && !tracking;

  const load = useCallback(async () => {
    setMessage(null);
    setFloorPrompt(null);
    void refreshToday().catch(() => undefined);
    try {
      const view = await api.profile();
      setProfileView(view);
      setProfileLoaded(true);
      const epoch = glowupStatusEpoch.current;
      try {
        const status = await api.glowupStatus();
        if (epoch === glowupStatusEpoch.current) {
          setGlowup(status);
        }
      } catch (error) {
        if (error instanceof ApiFailure && error.status === 401) {
          router.replace("/sign-in");
          return;
        }
      }
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 401) {
        router.replace("/sign-in");
        return;
      }
      setProfileLoaded(false);
      setMessage("Couldn't load your details, so saving is paused. Open Settings again to retry.");
    }
  }, [setMessage]);

  useFocusEffect(
    useCallback(() => {
      void load();
      // Typed text is for this visit only; onboarding may change the target while away.
      return () => {
        dirty.current = false;
      };
    }, [load]),
  );

  useFocusEffect(
    useCallback(() => {
      if (!dirty.current) {
        setText(today?.targetKcal ? String(today.targetKcal) : "");
      }
    }, [today?.targetKcal]),
  );

  async function applySuggestion(): Promise<void>
  {
    if (!profile) {
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      await api.saveProfile(profileSaveBody(profile, { applyTarget: true }));
      dirty.current = false;
      if (suggestion) {
        setText(String(suggestion.targetKcal));
      }
      await refreshToday().catch(() => undefined);
      await load();
      setMessage("Saved. It applies from today.", false);
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 401) {
        router.replace("/sign-in");
        return;
      }
      setMessage(error instanceof Error ? error.message : "Couldn't save that.");
    } finally {
      setSaving(false);
    }
  }

  async function saveTarget(setByClinician: boolean, kcal: number): Promise<void>
  {
    if (!Number.isFinite(kcal) || kcal < 800 || kcal > 6000) {
      setMessage("Pick a number between 800 and 6,000.");
      return;
    }
    setSaving(true);
    setMessage(null);
    setFloorPrompt(null);
    try {
      await api.setTarget({ kcal, setByClinician });
      // Reload: a clinician number ends suggestions, so the old one must go.
      dirty.current = false;
      await load();
      setMessage("Saved. It applies from today.", false);
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 401) {
        router.replace("/sign-in");
        return;
      }
      if (error instanceof ApiFailure && error.code === "INVALID_INPUT") {
        setMessage(error.message);
        return;
      }
      setMessage(error instanceof Error ? error.message : "Couldn't save that.");
    } finally {
      setSaving(false);
    }
  }

  function trySave(): void
  {
    if (!valid) {
      setMessage("Pick a number between 800 and 6,000.");
      return;
    }
    const floor = targetFloor(profile?.sex);
    // Same rule as the server: under 19 (birth year uncertain by one), any
    // number needs a doctor or dietitian behind it.
    const teen = profile != null && new Date().getFullYear() - profile.birthYear - 1 < 19;
    if (kcal < floor || teen) {
      setFloorPrompt({ floor, kcal, teen });
      return;
    }
    void saveTarget(false, kcal);
  }

  async function toggleTrack(on: boolean): Promise<void>
  {
    if (!profile) {
      return;
    }
    if (!on) {
      // Leaving "just track" means choosing a goal (and, under 19, being told
      // there's no number), so ask again rather than guess KEEP.
      openOnboarding();
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      await api.saveProfile(profileSaveBody(profile, {
        goal: "TRACK",
        pace: null,
        applyTarget: false,
      }));
      await refreshToday().catch(() => undefined);
      await load();
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 401) {
        router.replace("/sign-in");
        return;
      }
      setMessage(error instanceof Error ? error.message : "Couldn't save that.");
    } finally {
      setSaving(false);
    }
  }

  async function signOut(): Promise<void>
  {
    try {
      await authClient.signOut();
    } catch {
      // Offline: the server session ends on its own; forget it here regardless.
    } finally {
      await forgetSession();
      await SecureStore.deleteItemAsync("nomnom_onboarding_skipped").catch(() => undefined);
      signedOut();
      router.replace("/sign-in");
    }
  }

  function openOnboarding(): void
  {
    // Always edit mode from here: no Skip, and finishing returns to Settings.
    router.push({ pathname: "/onboarding", params: { mode: "edit" } });
  }

  function bumpGlowupStatusEpoch(): void
  {
    glowupStatusEpoch.current += 1;
    if (glowupStatusRefresh.current != null) {
      clearTimeout(glowupStatusRefresh.current);
      glowupStatusRefresh.current = null;
    }
  }

  // Polls every 3 s while rows are still waiting, for up to ~30 s (a flush runs at most 20 s).
  function scheduleGlowupStatusRefresh(polls = 10): void
  {
    if (glowupStatusRefresh.current != null) {
      clearTimeout(glowupStatusRefresh.current);
    }
    glowupStatusRefresh.current = setTimeout(() => {
      glowupStatusRefresh.current = null;
      const epoch = glowupStatusEpoch.current;
      void api.glowupStatus().then(
        (status) => {
          if (epoch === glowupStatusEpoch.current) {
            setGlowup(status);
            if (status.connected && status.pendingCount > 0 && polls > 1) {
              scheduleGlowupStatusRefresh(polls - 1);
            }
          }
        },
        (error) => {
          if (error instanceof ApiFailure && error.status === 401) {
            router.replace("/sign-in");
          }
        },
      );
    }, 3000);
  }

  async function connectGlowup(): Promise<void>
  {
    const code = glowupCode.trim();
    if (code.length < 8) {
      setMessage("Enter the Glow Up link code.");
      return;
    }
    bumpGlowupStatusEpoch();
    setGlowupBusy(true);
    setMessage(null);
    try {
      setGlowup(await api.connectGlowup({ code }));
      setGlowupCode("");
      setMessage("Connected to Glow Up.", false);
      scheduleGlowupStatusRefresh();
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 401) {
        router.replace("/sign-in");
        return;
      }
      setMessage(error instanceof Error ? error.message : "Couldn't connect to Glow Up.");
    } finally {
      setGlowupBusy(false);
    }
  }

  async function syncGlowupNow(): Promise<void>
  {
    bumpGlowupStatusEpoch();
    setGlowupBusy(true);
    setMessage(null);
    try {
      setGlowup(await api.syncGlowup());
      setMessage("Sending to Glow Up. The waiting count updates shortly.", false);
      scheduleGlowupStatusRefresh();
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 401) {
        router.replace("/sign-in");
        return;
      }
      setMessage(error instanceof Error ? error.message : "Couldn't sync with Glow Up.");
    } finally {
      setGlowupBusy(false);
    }
  }

  async function disconnectGlowup(): Promise<void>
  {
    bumpGlowupStatusEpoch();
    setGlowupBusy(true);
    setMessage(null);
    try {
      await api.disconnectGlowup();
      setGlowup({ connected: false, broken: false, memberLabel: null, pendingCount: 0 });
      setMessage("Disconnected from Glow Up.", false);
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 401) {
        router.replace("/sign-in");
        return;
      }
      setMessage(error instanceof Error ? error.message : "Couldn't disconnect from Glow Up.");
    } finally {
      setGlowupBusy(false);
    }
  }

  return (
    <ScrollView
      style={{ backgroundColor: p.ground }}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        paddingTop: insets.top + space(3),
        paddingHorizontal: space(5),
        paddingBottom: insets.bottom + space(8),
        gap: space(5),
      }}
    >
      <View style={styles.header}>
        <IconButton name="back" label="Back" onPress={() => router.back()} testID="settings-back" />
        <T variant="title">Settings</T>
        <View style={{ width: 44 }} />
      </View>

      <Card>
        <T variant="label">Daily calories</T>
        <T variant="small" muted style={{ marginTop: space(1) }}>
          A guide on the home screen. Going over never touches your streak.
        </T>

        {tracking ? (
          <View style={{ marginTop: space(4), gap: space(3) }}>
            <T variant="body">
              Just tracking. The home screen shows no daily number.
            </T>
            <Button
              label="Show a daily number"
              kind="soft"
              onPress={openOnboarding}
              testID="show-daily-number"
            />
          </View>
        ) : (
          <>
            {showSuggestion ? (
              <View style={[styles.suggestRow, { marginTop: space(4) }]}>
                <T variant="small" muted numeric testID="suggested-line">
                  {`Suggested: about ${suggestion.targetKcal.toLocaleString()}`}
                </T>
                <Button
                  label="Use it"
                  kind="soft"
                  onPress={() => void applySuggestion()}
                  loading={saving}
                  testID="use-suggestion"
                  style={styles.inlineButton}
                />
              </View>
            ) : null}
            <View style={styles.targetRow}>
              <TextInput
                value={text}
                onChangeText={(value) => {
                  dirty.current = true;
                  setFloorPrompt(null);
                  setText(value.replace(/[^0-9]/g, ""));
                }}
                keyboardType="number-pad"
                maxLength={4}
                placeholder="2000"
                placeholderTextColor={p.inkMuted}
                style={[styles.input, { backgroundColor: p.sunk, color: p.ink }]}
                testID="target-kcal"
                accessibilityLabel="Daily calories"
              />
              <T variant="label" muted>kcal a day</T>
            </View>
            {floorPrompt != null ? (
              <View style={{ marginTop: space(3), gap: space(3) }}>
                <T variant="small">
                  {floorPrompt.teen
                    ? "nomnom only sets a number under 19 if a doctor or dietitian gave it. Did they?"
                    : `${floorPrompt.kcal.toLocaleString()} is under ${floorPrompt.floor.toLocaleString()}, the lowest we suggest. Did a doctor or dietitian set it?`}
                </T>
                <View style={styles.floorRow}>
                  <Button
                    label="Yes"
                    kind="soft"
                    onPress={() => void saveTarget(true, floorPrompt.kcal)}
                    loading={saving}
                    testID="floor-yes"
                    style={styles.floorButton}
                  />
                  <Button
                    label="No"
                    kind="ghost"
                    onPress={() => {
                      setFloorPrompt(null);
                      setMessage("Kept your current number. Talk to a doctor before going lower.", false);
                    }}
                    testID="floor-no"
                    style={styles.floorButton}
                  />
                </View>
              </View>
            ) : null}
            {message ? (
              <T variant="small" color={message.bad ? p.danger : p.accent} style={{ marginTop: space(3) }}>{message.text}</T>
            ) : null}
            <Button
              label="Save target"
              kind="soft"
              onPress={trySave}
              loading={saving}
              disabled={!changed || !profileLoaded}
              style={{ marginTop: space(4) }}
              testID="target-save"
            />
          </>
        )}

        {profile && tracking ? null : (
          <PressScale
            onPress={openOnboarding}
            accessibilityLabel={profile ? "Recalculate suggested number" : "Get a suggested number"}
            testID="open-onboarding"
            style={{ marginTop: space(2), alignSelf: "flex-start", minHeight: 44, justifyContent: "center" }}
          >
            <T variant="small" color={p.accent}>
              {profile ? "Recalculate" : "Get a suggested number"}
            </T>
          </PressScale>
        )}
      </Card>

      {profile ? (
        <View style={styles.trackRow}>
          <View style={{ flex: 1 }}>
            <T variant="label">Just track</T>
            <T variant="small" muted style={{ marginTop: space(1) }}>Hide the daily number</T>
          </View>
          <Switch
            value={tracking}
            onValueChange={(on) => void toggleTrack(on)}
            trackColor={{ false: p.inkMuted, true: p.accent }}
            ios_backgroundColor={p.inkMuted}
            thumbColor={tracking ? p.onAccent : p.surface}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="Just track, hide the daily number"
            testID="just-track-switch"
          />
        </View>
      ) : null}

      <View style={{ paddingHorizontal: space(1) }}>
        <T variant="label">Look</T>
        <View style={styles.themeRow} accessibilityRole="radiogroup">
          {THEMES.map((t) => (
            <Chip
              key={t.value}
              label={t.label}
              selected={theme === t.value}
              onPress={() => setThemeChoice(t.value)}
              testID={`theme-${t.value}`}
            />
          ))}
        </View>
      </View>

      <Card>
        <T variant="label">Glow Up</T>
        <T variant="small" muted style={{ marginTop: space(1) }}>
          Send meals and weigh-ins to your Glow Up account.
        </T>
        {glowup?.connected ? (
          <View style={{ marginTop: space(4), gap: space(3) }}>
            <T variant="body">
              {`Connected as ${glowup.memberLabel ?? "your account"}`}
            </T>
            <T variant="small" muted>
              {glowup.pendingCount > 0
                ? `${glowup.pendingCount.toLocaleString()} waiting to send`
                : "Everything is up to date"}
            </T>
            <Button
              label="Sync now"
              kind="soft"
              onPress={() => void syncGlowupNow()}
              loading={glowupBusy}
              testID="glowup-sync"
            />
            <Button
              label="Disconnect"
              kind="ghost"
              onPress={() => void disconnectGlowup()}
              loading={glowupBusy}
              testID="glowup-disconnect"
            />
          </View>
        ) : glowup?.broken ? (
          <View style={{ marginTop: space(4), gap: space(3) }}>
            <T variant="body">Reconnect with a new Glow Up link code.</T>
            <View style={styles.targetRow}>
              <TextInput
                value={glowupCode}
                onChangeText={setGlowupCode}
                autoCapitalize="characters"
                autoCorrect={false}
                placeholder="ABCD-EFGH"
                placeholderTextColor={p.inkMuted}
                style={[styles.glowupInput, { backgroundColor: p.sunk, color: p.ink }]}
                testID="glowup-code"
                accessibilityLabel="Glow Up link code"
              />
            </View>
            <Button
              label="Reconnect"
              kind="soft"
              onPress={() => void connectGlowup()}
              loading={glowupBusy}
              disabled={glowupCode.trim().length < 8}
              testID="glowup-connect"
            />
            <Button
              label="Disconnect"
              kind="ghost"
              onPress={() => void disconnectGlowup()}
              loading={glowupBusy}
              testID="glowup-disconnect"
            />
          </View>
        ) : (
          <View style={{ marginTop: space(4), gap: space(3) }}>
            <View style={styles.targetRow}>
              <TextInput
                value={glowupCode}
                onChangeText={setGlowupCode}
                autoCapitalize="characters"
                autoCorrect={false}
                placeholder="ABCD-EFGH"
                placeholderTextColor={p.inkMuted}
                style={[styles.glowupInput, { backgroundColor: p.sunk, color: p.ink }]}
                testID="glowup-code"
                accessibilityLabel="Glow Up link code"
              />
            </View>
            <Button
              label="Connect"
              kind="soft"
              onPress={() => void connectGlowup()}
              loading={glowupBusy}
              disabled={glowupCode.trim().length < 8}
              testID="glowup-connect"
            />
          </View>
        )}
      </Card>

      <View style={{ paddingHorizontal: space(1) }}>
        <T variant="label">How the game works</T>
        <T variant="small" muted style={{ marginTop: space(2) }}>
          Each meal you log is 10 XP (up to five a day), a weigh-in is 10, and doing both earns 10 more. Any log keeps your
          streak alive, and one missed day is forgiven.
        </T>
      </View>

      <PressScale
        onPress={() => {
          Linking.openURL("tel:1800334673").catch(() => setMessage("Call Butterfly on 1800 33 4673."));
        }}
        accessibilityLabel="Call Butterfly helpline"
        testID="butterfly-helpline"
        style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", minHeight: 44, paddingHorizontal: space(1) }}
      >
        <T variant="small" muted>Food feeling hard? Butterfly: </T>
        <T variant="small" color={p.accent} numeric>1800 33 4673</T>
      </PressScale>

      <Button label="Sign out" kind="ghost" onPress={() => void signOut()} testID="sign-out" />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  targetRow: { flexDirection: "row", alignItems: "center", gap: space(3), marginTop: space(4) },
  suggestRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space(3) },
  inlineButton: { minHeight: 44, paddingHorizontal: space(4) },
  input: {
    width: 128,
    minHeight: 56,
    borderRadius: radius.row,
    paddingHorizontal: space(4),
    fontFamily: font.display,
    fontSize: 26,
  },
  glowupInput: {
    flex: 1,
    minHeight: 56,
    borderRadius: radius.row,
    paddingHorizontal: space(4),
    fontFamily: font.display,
    fontSize: 22,
    letterSpacing: 1,
  },
  floorRow: { flexDirection: "row", gap: space(3) },
  floorButton: { flex: 1, minHeight: 48 },
  themeRow: { flexDirection: "row", gap: space(2), marginTop: space(3) },
  trackRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space(4),
    paddingHorizontal: space(1),
  },
});