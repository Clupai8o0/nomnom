import { Fredoka_500Medium, Fredoka_600SemiBold } from "@expo-google-fonts/fredoka";
import { NunitoSans_400Regular, NunitoSans_600SemiBold, NunitoSans_700Bold } from "@expo-google-fonts/nunito-sans";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useEffect, useState } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { configurePurchases } from "@/lib/purchases";
// Loaded first so a 401 from any screen signs out (see lib/session.ts).
import "@/lib/session";
import { loadThemeChoice, usePalette, useScheme } from "@/lib/theme";

void SplashScreen.preventAutoHideAsync();

export default function RootLayout()
{
  const p = usePalette();
  const scheme = useScheme();
  const [themeReady, setThemeReady] = useState(false);
  useEffect(() => {
    void loadThemeChoice().finally(() => setThemeReady(true));
    void configurePurchases();
  }, []);
  const [loaded, error] = useFonts({
    Fredoka_500Medium,
    Fredoka_600SemiBold,
    NunitoSans_400Regular,
    NunitoSans_600SemiBold,
    NunitoSans_700Bold,
  });

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(p.ground);
  }, [p.ground]);

  useEffect(() => {
    if ((loaded || error) && themeReady) {
      void SplashScreen.hideAsync();
    }
  }, [loaded, error, themeReady]);

  if ((!loaded && !error) || !themeReady) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: p.ground },
          animation: "slide_from_right",
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="sign-in" options={{ animation: "fade" }} />
        <Stack.Screen name="confirm-email" options={{ animation: "fade" }} />
        <Stack.Screen
          name="snap"
          options={{ presentation: "fullScreenModal", animation: "fade", contentStyle: { backgroundColor: "#000" } }}
        />
        <Stack.Screen name="meal" options={{ animation: "fade" }} />
        <Stack.Screen name="share" options={{ animation: "none" }} />
        <Stack.Screen name="weigh" options={{ animation: "fade" }} />
        <Stack.Screen name="edit/[id]" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="plus" options={{ presentation: "modal", animation: "slide_from_bottom" }} />
        <Stack.Screen name="soon" />
        <Stack.Screen name="consent" options={{ animation: "fade", gestureEnabled: false }} />
      </Stack>
    </SafeAreaProvider>
  );
}
