/**
 * Android's share sheet lands here (plugins/with-share-intent.js turns the
 * share into nomnom://share?uri=content://...). Copy the photo into the cache,
 * then go straight to the meal estimate, with home underneath so saving the
 * meal has somewhere to go back to.
 */

import { Directory, File, Paths } from "expo-file-system";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { consentRoute, readAiConsent } from "@/lib/consent";
import { usePalette } from "@/lib/theme";

/**
 * Another app's content only; a deep link can't point into our own files.
 * A plain authority, no "0@" user prefix: Android strips it, so
 * content://0@com.clupai.nomnom... would reach our own provider.
 */
function sharedSource(uri: string | undefined): string | null
{
  const match = uri?.match(/^content:\/\/([A-Za-z0-9._-]+)\//);
  return match && !match[1].startsWith("com.clupai.nomnom") ? uri! : null;
}

async function copyShared(source: string): Promise<string>
{
  const dir = new Directory(Paths.cache, "shared");
  if (dir.exists) {
    dir.delete();
  }
  dir.create({ intermediates: true });
  const target = new File(dir, `shared-${Date.now()}.jpg`);
  // Async and off the UI thread: a cloud photo may download first.
  await new File(source).copy(target);
  return target.uri;
}

export default function Share()
{
  const p = usePalette();
  const { uri } = useLocalSearchParams<{ uri?: string }>();

  useEffect(() => {
    let live = true;
    void (async () => {
      const source = sharedSource(uri);
      const photo = source ? await copyShared(source).catch(() => null) : null;
      if (!live) {
        return;
      }
      if (!photo) {
        router.replace("/");
        return;
      }
      // Home goes underneath on a cold start, so Cancel and Save have somewhere to go back to.
      const land = (route: Href): void => {
        if (router.canGoBack()) {
          router.replace(route);
        } else {
          router.replace("/");
          router.push(route);
        }
      };
      const consent = await readAiConsent();
      if (!live) {
        return;
      }
      if (consent === null) {
        land(consentRoute({ pathname: "/meal", uri: photo }));
      } else if (consent === "allowed") {
        land({ pathname: "/meal", params: { uri: photo } });
      } else {
        land({ pathname: "/meal" });
      }
    })();
    return () => {
      live = false;
    };
  }, [uri]);

  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: p.ground }}>
      <ActivityIndicator color={p.accent} />
    </View>
  );
}
