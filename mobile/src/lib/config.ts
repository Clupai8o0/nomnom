import { Platform } from "react-native";

/**
 * Where the API lives. Set EXPO_PUBLIC_API_URL to point at production or a
 * LAN address; without it a dev build talks to the Next server on this Mac —
 * 10.0.2.2 is how the Android emulator spells the host's localhost.
 */
function resolveApiBase(): string
{
  const explicit = process.env.EXPO_PUBLIC_API_URL;
  if (explicit) {
    return explicit.replace(/\/$/, "");
  }
  if (!__DEV__) {
    return "https://nomnom.clupai.com";
  }
  return Platform.OS === "android" ? "http://10.0.2.2:3000" : "http://localhost:3000";
}

export const apiBase = resolveApiBase();
