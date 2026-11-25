/**
 * Waitlist for features that are not out yet. Cards come from GET /me.
 */

import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FeatureGlyph } from "@/components/FeatureGlyph";
import { Icon } from "@/components/Icon";
import { Button, Card, IconButton, T } from "@/components/ui";
import { ApiFailure } from "@/lib/api";
import { joinWaitlist, waitlistFeatures, type MeView } from "@/lib/launch";
import { meWaitlistJoined, refreshMe, sameSession, sessionToken, useAppState } from "@/lib/store";
import { space, usePalette } from "@/lib/theme";
import { leaveToSignIn } from "@/lib/session";

function WaitlistCard({
  feature,
  onJoined,
}: {
  feature: MeView["features"][number];
  onJoined: (joined: string[]) => void;
})
{
  const p = usePalette();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const joining = useRef(false);

  async function join(): Promise<void>
  {
    if (feature.joined || busy || joining.current) {
      return;
    }
    joining.current = true;
    setBusy(true);
    setProblem(null);
    const token = sessionToken();
    try {
      const { joined } = await joinWaitlist(feature.key);
      // Signed out (or into another account) while this was in flight: drop it.
      if (!sameSession(token)) {
        return;
      }
      meWaitlistJoined(joined);
      onJoined(joined);
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 401) {
        void leaveToSignIn();
        return;
      }
      setProblem(error instanceof ApiFailure ? error.message : "Couldn't join the waitlist.");
    } finally {
      joining.current = false;
      setBusy(false);
    }
  }

  return (
    <Card style={{ gap: space(3.5) }}>
      <View style={styles.head}>
        <FeatureGlyph featureKey={feature.key} />
        <View style={{ flex: 1 }}>
          <T variant="title" style={{ fontSize: 22, lineHeight: 26 }}>{feature.title}</T>
          <T variant="small" muted style={{ marginTop: space(1) }}>{feature.blurb}</T>
        </View>
      </View>
      {feature.joined ? (
        <View style={[styles.joined, { backgroundColor: p.sunk }]}>
          <Icon name="check" size={20} color={p.accent} />
          <T variant="label" muted style={{ flexShrink: 1, minWidth: 140 }} testID={`soon-joined-${feature.key}`}>
            You&apos;re on the list
          </T>
        </View>
      ) : (
        <>
          <Button
            label="Join the waitlist"
            kind="soft"
            onPress={() => void join()}
            loading={busy}
            testID={`soon-join-${feature.key}`}
            style={{ minHeight: 48 }}
          />
          {problem ? <T variant="small" color={p.danger}>{problem}</T> : null}
        </>
      )}
    </Card>
  );
}

export default function SoonScreen()
{
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { me, meFailed } = useAppState();

  useFocusEffect(
    useCallback(() => {
      void refreshMe();
    }, []),
  );

  const features = waitlistFeatures(me);

  return (
    <ScrollView
      style={{ backgroundColor: p.ground }}
      contentContainerStyle={{
        paddingTop: insets.top + space(3),
        paddingHorizontal: space(5),
        paddingBottom: insets.bottom + space(8),
        gap: space(4),
      }}
    >
      <View style={styles.header}>
        <IconButton name="back" label="Back" onPress={() => router.back()} testID="soon-back" />
        <T variant="label" style={{ fontSize: 17, flex: 1, textAlign: "center", marginRight: 44 }}>Coming soon</T>
      </View>
      <View style={{ paddingHorizontal: space(1) }}>
        <T variant="title" style={{ fontSize: 30, lineHeight: 34 }}>What we&apos;re making next</T>
        <T variant="body" muted style={{ marginTop: space(1.5) }}>
          Join a list and you&apos;ll be first in when it&apos;s ready. One email, no spam.
        </T>
      </View>
      {!me && meFailed ? (
        <Card style={{ gap: space(3) }}>
          <T variant="body" testID="soon-offline">Can&apos;t reach nomnom right now.</T>
          <Button label="Try again" kind="soft" onPress={() => void refreshMe()} testID="soon-retry" />
        </Card>
      ) : null}
      {features.map((feature) => (
        <WaitlistCard key={feature.key} feature={feature} onJoined={() => undefined} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center" },
  head: { flexDirection: "row", gap: space(3.5), alignItems: "flex-start" },
  joined: {
    minHeight: 48,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space(2),
  },
});