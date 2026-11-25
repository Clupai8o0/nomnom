import { StyleSheet, View } from "react-native";
import { Icon, featureIcon, type FeatureKey } from "./Icon";
import { usePalette } from "@/lib/theme";

export function FeatureGlyph({
  featureKey,
  size = 48,
  tone = "gold",
}: {
  featureKey: FeatureKey;
  size?: number;
  tone?: "gold" | "soft";
})
{
  const p = usePalette();
  const bg = tone === "gold" ? p.goldSoft : p.accentSoft;
  const fg = tone === "soft" ? p.accent : p.ink;
  const icon = Math.round(size * 0.54);
  return (
    <View style={[styles.box, { width: size, height: size, borderRadius: size * 0.29, backgroundColor: bg }]}>
      <Icon name={featureIcon(featureKey)} size={icon} color={fg} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: "center", justifyContent: "center", flexShrink: 0 },
});