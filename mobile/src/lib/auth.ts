/**
 * Better Auth on the phone. The Expo plugin keeps the session cookie in the
 * secure store and hands it back through `getCookie()`, which `api.ts` sends
 * on every request. Sessions last 90 days on the server and refresh daily, so
 * signing in is a once-a-season thing.
 */

import { createAuthClient } from "better-auth/react";
import { expoClient } from "@better-auth/expo/client";
import * as SecureStore from "expo-secure-store";
import { apiBase } from "./config";

const PREFIX = "nomnom";

export const authClient = createAuthClient({
  baseURL: apiBase,
  plugins: [
    expoClient({
      scheme: "nomnom",
      storagePrefix: PREFIX,
      storage: SecureStore,
    }),
  ],
});

/**
 * Drop the stored session even when the sign-out call never reached the
 * server (offline). Same keys the Expo plugin writes.
 */
export async function forgetSession(): Promise<void>
{
  await SecureStore.setItemAsync(`${PREFIX}_cookie`, "{}").catch(() => undefined);
  await SecureStore.deleteItemAsync(`${PREFIX}_session_data`).catch(() => undefined);
}
