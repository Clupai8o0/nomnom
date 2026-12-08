/**
 * Shown once before the first photo is sent, and again from Settings → Privacy.
 * design/launch-screens.html
 */

import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/Icon";
import { Button, T } from "@/components/ui";
import { writeAiConsent } from "@/lib/consent";
import { space, usePalette } from "@/lib/theme";

function routeAfter(allowed: boolean, params: {
  pathname?: string;
  uri?: string;
  describe?: string;
}): void
{
  const pathname = params.pathname ?? "/";
  if (pathname === "/settings" || pathname.startsWith("/edit/")) {
    // Opened with push from Settings or a meal being fixed: go back to it, so
    // nothing typed there is lost and no second copy is stacked.
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(pathname === "/settings" ? "/settings" : "/");
    }
    return;
  }
  if (pathname === "/meal") {
    if (!allowed) {
      router.replace({ pathname: "/meal" });
      return;
    }
    router.replace({
      pathname: "/meal",
      params: {
        ...(params.uri ? { uri: params.uri } : {}),
        ...(params.describe ? { describe: params.describe } : {}),
      },
    });
    return;
  }
  if (pathname === "/weigh") {
    router.replace(allowed && params.uri ? { pathname: "/weigh", params: { uri: params.uri } } : { pathname: "/weigh" });
    return;
  }
  router.replace("/");
}

export default function ConsentScreen()
{
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { pathname, uri, describe, reason } = useLocalSearchParams<{
    pathname?: string;
    uri?: string;
    describe?: string;
    reason?: string;
  }>();

  const answering = useRef(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function answer(allowed: boolean): Promise<void>
  {
    if (answering.current) {
      return;
    }
    answering.current = true;
    try {
      await writeAiConsent(allowed);
      routeAfter(allowed, { pathname, uri, describe });
    } catch {
      answering.current = false;
      setProblem("Couldn't save that. Try again.");
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: p.ground }}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + space(4),
          paddingHorizontal: space(5),
          paddingBottom: space(4),
          gap: space(4),
        }}
      >
        <View style={[styles.art, { backgroundColor: p.goldSoft }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={styles.plate}>
            <View style={styles.rim} />
            <View style={[styles.food, { width: 46, height: 40, left: 30, top: 45, backgroundColor: "#E0A33F" }]} />
            <View style={[styles.food, { width: 40, height: 36, left: 67, top: 77, backgroundColor: "#5F8F3A" }]} />
            <View style={[styles.food, { width: 30, height: 28, left: 44, top: 91, backgroundColor: "#C4532C" }]} />
          </View>
        </View>
        <T variant="title" style={{ fontSize: 30, lineHeight: 34 }} testID="consent-title">
          Claude reads your photo
        </T>
        {reason ? <T variant="small" color={p.danger}>{reason}</T> : null}
        {problem ? <T variant="small" color={p.danger}>{problem}</T> : null}
        <View style={{ gap: space(3.5) }}>
          <View style={styles.fact}>
            <Icon name="check" size={22} color={p.accent} />
            <T variant="body" style={{ flex: 1 }}>
              Each meal or scale photo goes to Claude, by Anthropic, to read the calories or the number.
            </T>
          </View>
          <View style={styles.fact}>
            <Icon name="check" size={22} color={p.accent} />
            <T variant="body" style={{ flex: 1 }}>
              Anthropic doesn&apos;t train on it, and nomnom never stores the photo. It stays on your phone.
            </T>
          </View>
          <View style={styles.fact}>
            <Icon name="check" size={22} color={p.accent} />
            <T variant="body" style={{ flex: 1 }}>
              The number is an estimate, not medical advice.
            </T>
          </View>
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: space(5), paddingBottom: insets.bottom + space(6), gap: space(2.5) }}>
        <Button
          label="OK, read my photos"
          onPress={() => void answer(true)}
          testID="consent-allow"
        />
        <Button
          label="Not now, I'll type numbers"
          kind="ghost"
          onPress={() => void answer(false)}
          testID="consent-decline"
          style={{ minHeight: 44 }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  art: { height: 220, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  // A plate with food on it, drawn the same as the iPhone app's.
  plate: {
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: "#F5F1E8",
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  rim: { position: "absolute", left: 25, top: 25, width: 100, height: 100, borderRadius: 50, borderWidth: 5, borderColor: "#E6DFD0" },
  food: { position: "absolute", borderRadius: 999 },
  fact: { flexDirection: "row", gap: space(3), alignItems: "flex-start" },
});