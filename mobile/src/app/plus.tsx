/**
 * nomnom Plus paywall. Prices from RevenueCat; perks from GET /me.
 */

import * as WebBrowser from "expo-web-browser";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { PurchasesPackage } from "react-native-purchases";
import { PACKAGE_TYPE } from "react-native-purchases";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FeatureGlyph } from "@/components/FeatureGlyph";
import { Icon } from "@/components/Icon";
import { Button, Card, IconButton, T } from "@/components/ui";
import { plusFeatures } from "@/lib/launch";
import {
  fetchPlusOffering,
  manageSubscriptionsUrl,
  purchasePackage,
  restorePurchases,
  revenueCatEnabled,
} from "@/lib/purchases";
import { refreshMe, useAppState } from "@/lib/store";
import { font, lift, radius, space, usePalette } from "@/lib/theme";

const TERMS = "https://nomnom.clupai.com/terms";
const PRIVACY = "https://nomnom.clupai.com/privacy";

function formatRenewal(pkg: PurchasesPackage | null): string
{
  if (!pkg) {
    return "Renews until you cancel in your store account.";
  }
  const yearly = pkg.packageType === PACKAGE_TYPE.ANNUAL;
  return yearly
    ? "Renews yearly until you cancel in your store account."
    : "Renews monthly until you cancel in your store account.";
}

export default function PlusScreen()
{
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { me } = useAppState();
  const rcOn = revenueCatEnabled();
  const perks = plusFeatures(me);

  const [packages, setPackages] = useState<PurchasesPackage[]>([]);
  const [picked, setPicked] = useState<PurchasesPackage | null>(null);
  const [busy, setBusy] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  /** False once the paywall closes, so a late poll or timer can't navigate elsewhere. */
  const alive = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** One store action at a time; the ref stops a second tap before the re-render. */
  const acting = useRef(false);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (timer.current) {
        clearTimeout(timer.current);
      }
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void refreshMe();
      if (rcOn) {
        void (async () => {
          try {
            const offering = await fetchPlusOffering();
            if (cancelled) {
              return;
            }
            const available = offering?.availablePackages ?? [];
            setPackages(available);
            setPicked((prev) => {
              if (prev && available.some((pkg) => pkg.identifier === prev.identifier)) {
                return prev;
              }
              const yearly = available.find((pkg) => pkg.packageType === PACKAGE_TYPE.ANNUAL);
              const monthly = available.find((pkg) => pkg.packageType === PACKAGE_TYPE.MONTHLY);
              return yearly ?? monthly ?? available[0] ?? null;
            });
          } catch {
            if (!cancelled) {
              setProblem("Couldn't load prices from the store.");
            }
          }
        })();
      }
      return () => {
        cancelled = true;
      };
    }, [rcOn, setPicked]),
  );

  const legal = useMemo(() => formatRenewal(picked), [picked]);
  const hasPlus = me?.plan.plus === true;

  /** The webhook usually lands within a few seconds; give up after about 12. */
  async function pollPlus(): Promise<boolean>
  {
    const deadline = Date.now() + 12_000;
    while (alive.current && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      if (!alive.current) {
        return false;
      }
      const view = await refreshMe();
      if (view?.plan.plus) {
        return true;
      }
    }
    return false;
  }

  function closeSoon(): void
  {
    setSuccess(true);
    timer.current = setTimeout(() => {
      if (alive.current) {
        router.back();
      }
    }, 1200);
  }

  async function accountId(): Promise<string | null>
  {
    return me?.user.id ?? (await refreshMe())?.user.id ?? null;
  }

  async function startPlus(): Promise<void>
  {
    if (!rcOn || !picked || hasPlus || acting.current) {
      return;
    }
    acting.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const userId = await accountId();
      if (!userId) {
        setProblem("Can't reach nomnom. Check your connection.");
        return;
      }
      if ((await purchasePackage(picked, userId)) === "cancelled") {
        return;
      }
      const got = await pollPlus();
      if (!alive.current) {
        return;
      }
      if (got) {
        closeSoon();
      } else {
        setProblem("Purchase went through, but Plus isn't on yet. It can take a minute; check Settings soon.");
      }
    } catch (error) {
      if (alive.current) {
        setProblem(error instanceof Error ? error.message : "Couldn't start Plus.");
      }
    } finally {
      acting.current = false;
      if (alive.current) {
        setBusy(false);
      }
    }
  }

  async function restore(): Promise<void>
  {
    if (!rcOn || acting.current) {
      return;
    }
    acting.current = true;
    setRestoreBusy(true);
    setProblem(null);
    try {
      const userId = await accountId();
      if (!userId) {
        setProblem("Can't reach nomnom. Check your connection.");
        return;
      }
      await restorePurchases(userId);
      const got = await pollPlus();
      if (!alive.current) {
        return;
      }
      if (got) {
        closeSoon();
      } else {
        setProblem("No active Plus subscription found for this store account.");
      }
    } catch (error) {
      if (alive.current) {
        setProblem(error instanceof Error ? error.message : "Couldn't restore purchases.");
      }
    } finally {
      acting.current = false;
      if (alive.current) {
        setRestoreBusy(false);
      }
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: p.ground }}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + space(3),
          paddingHorizontal: space(5),
          paddingBottom: space(4),
          gap: space(5),
        }}
      >
        <IconButton name="close" label="Close" onPress={() => router.back()} testID="plus-close" />
        <View style={styles.hero}>
          <View style={[styles.mark, { backgroundColor: p.accent }, lift(p, 2)]}>
            <Icon name="sync" size={38} color={p.onAccent} />
          </View>
          <T variant="title" style={{ fontSize: 34, lineHeight: 38 }} testID="plus-title">nomnom Plus</T>
          <T variant="body" muted>Your log, wherever you want it.</T>
        </View>
        <Card>
          {perks.map((perk, index) => (
            <View key={perk.key} style={[styles.perk, index > 0 ? { marginTop: space(4.5) } : null]}>
              <FeatureGlyph featureKey={perk.key} tone="soft" />
              <View style={{ flex: 1 }}>
                <T variant="label" style={{ fontSize: 17 }}>{perk.title}</T>
                <T variant="small" muted style={{ marginTop: space(0.5) }}>{perk.blurb}</T>
              </View>
            </View>
          ))}
        </Card>
        {rcOn && !hasPlus && packages.length > 0 ? (
          <View style={styles.plans}>
            {packages.map((pkg) => {
              const on = picked?.identifier === pkg.identifier;
              const yearly = pkg.packageType === PACKAGE_TYPE.ANNUAL;
              return (
                <Pressable
                  key={pkg.identifier}
                  onPress={() => setPicked(pkg)}
                  style={[
                    styles.plan,
                    { backgroundColor: p.surface, borderColor: on ? p.accent : p.sunk },
                  ]}
                  testID={`plus-plan-${pkg.packageType}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  {yearly ? (
                    <View style={[styles.planTag, { backgroundColor: p.gold }]}>
                      <T variant="small" style={{ fontFamily: font.bodyBold, color: "#1F1B17" }}>2 months free</T>
                    </View>
                  ) : null}
                  <T variant="small" muted>{yearly ? "Yearly" : "Monthly"}</T>
                  <T variant="title" numeric style={{ fontSize: 26, lineHeight: 30 }}>
                    {pkg.product.priceString}
                  </T>
                  <T variant="small" muted>
                    {yearly ? "a year" : "a month"}
                  </T>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        <T variant="small" muted style={{ textAlign: "center" }}>
          Snapping, weigh-ins and your streak stay free.
        </T>
        {problem ? <T variant="small" color={p.danger} style={{ textAlign: "center" }}>{problem}</T> : null}
        {success ? (
          <T variant="label" color={p.accent} style={{ textAlign: "center" }} testID="plus-success">
            Plus is on. Thanks for supporting nomnom.
          </T>
        ) : null}
      </ScrollView>
      <View style={{ paddingHorizontal: space(5), paddingBottom: insets.bottom + space(6), gap: space(2.5) }}>
        {hasPlus ? (
          <>
            <T variant="label" color={p.accent} style={{ textAlign: "center" }} testID="plus-on">
              {me?.plan.source === "STORE" ? "You have Plus." : "You have Plus, on the house."}
            </T>
            {me?.plan.source === "STORE" ? (
              <Button
                label="Manage subscription"
                kind="soft"
                onPress={() => void WebBrowser.openBrowserAsync(manageSubscriptionsUrl())}
                testID="plus-manage"
              />
            ) : (
              <Button label="Done" kind="soft" onPress={() => router.back()} testID="plus-done" />
            )}
          </>
        ) : (
          <>
            <Button
              label={rcOn ? "Start Plus" : "Coming soon"}
              onPress={() => void startPlus()}
              loading={busy}
              disabled={!rcOn || !picked || restoreBusy}
              testID="plus-start"
            />
            <Text style={[styles.legal, { color: p.inkMuted, fontFamily: font.bodySemi }]}>{legal}</Text>
          </>
        )}
        <View style={styles.links}>
          {rcOn && !hasPlus ? (
            <Pressable
              onPress={() => void restore()}
              disabled={busy || restoreBusy}
              style={styles.linkHit}
              accessibilityRole="button"
              accessibilityState={{ disabled: busy || restoreBusy, busy: restoreBusy }}
              testID="plus-restore"
            >
              <Text style={[styles.link, { color: p.inkMuted, fontFamily: font.bodySemi }]}>
                {restoreBusy ? "Restoring…" : "Restore purchases"}
              </Text>
            </Pressable>
          ) : null}
          <Pressable onPress={() => void WebBrowser.openBrowserAsync(TERMS)} style={styles.linkHit} accessibilityRole="link">
            <Text style={[styles.link, { color: p.inkMuted, fontFamily: font.bodySemi }]}>Terms</Text>
          </Pressable>
          <Pressable onPress={() => void WebBrowser.openBrowserAsync(PRIVACY)} style={styles.linkHit} accessibilityRole="link">
            <Text style={[styles.link, { color: p.inkMuted, fontFamily: font.bodySemi }]}>Privacy</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: "center", gap: space(2.5), paddingHorizontal: space(2) },
  mark: { width: 76, height: 76, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  perk: { flexDirection: "row", gap: space(3.5), alignItems: "flex-start" },
  plans: { flexDirection: "row", gap: space(3) },
  plan: {
    flex: 1,
    borderRadius: radius.card - 4,
    padding: space(4),
    borderWidth: 2,
    gap: space(1),
    position: "relative",
  },
  planTag: {
    position: "absolute",
    top: -10,
    right: space(3),
    borderRadius: radius.tag,
    paddingHorizontal: space(2.5),
    paddingVertical: space(1.25),
  },
  legal: { textAlign: "center", lineHeight: 17, fontSize: 12 },
  links: { flexDirection: "row", justifyContent: "center", gap: space(4) },
  linkHit: { minHeight: 44, justifyContent: "center", paddingHorizontal: space(1) },
  link: { textDecorationLine: "underline", fontSize: 13 },
});