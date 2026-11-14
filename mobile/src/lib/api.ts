/**
 * The typed door to /api/v1. Types come straight from the server's contract
 * (`lib/contract.ts` at the repo root) with `import type`, so they can never
 * drift and nothing from the server is bundled into the app.
 */

import type {
  AboutYou,
  AnalyzeMealRequest,
  ApiError,
  LogMealRequest,
  LogMealResponse,
  LogWeightRequest,
  LogWeightResponse,
  Meal,
  MealDraft,
  PhotoInput,
  ProfileView,
  SaveProfileRequest,
  SetTargetRequest,
  TargetOptions,
  TodayView,
  UpdateMealRequest,
  WeightReading,
  ConnectGlowupRequest,
  GlowupStatus,
} from "../../../lib/contract";
import { authClient } from "./auth";
import { apiBase } from "./config";

export type {
  AboutYou, AnalyzeMealRequest, Goal, LogMealResponse, LogWeightResponse, Meal, MealDraft, MealQuestion, Pace,
  Profile, ProfileView, Progress, Reward, SaveProfileRequest, Sex, TargetOption, TargetOptions,
  TodayView, WeighIn, WeightReading, GlowupStatus,
} from "../../../lib/contract";

export class ApiFailure extends Error {
  readonly code: string;
  readonly status: number;

  constructor(status: number, code: string, message: string)
  {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Photo reads wait on Claude; everything else should be quick. */
function deadlineMs(path: string): number
{
  return path.endsWith("/analyze") || path.endsWith("/read") ? 60_000 : 15_000;
}

function deviceTimezone(): string | null
{
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T>
{
  const cookie = await authClient.getCookie();
  const zone = deviceTimezone();
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), deadlineMs(path));
  let response: Response;
  try {
    response = await fetch(`${apiBase}/api/v1${path}`, {
      method,
      signal: abort.signal,
      headers: {
        ...(cookie ? { Cookie: cookie } : {}),
        ...(zone ? { "X-Timezone": zone } : {}),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      // "include" can override the cookie set by hand above.
      credentials: "omit",
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    // No answer, or no answer in time: either way the request may have landed,
    // so status 0 keeps the frozen-retry path (see lib/hold.ts).
    throw new ApiFailure(0, "OFFLINE", abort.signal.aborted
      ? "nomnom is taking too long. Try again."
      : "Can't reach nomnom. Check your connection.");
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    let parsed: ApiError | null = null;
    try {
      parsed = (await response.json()) as ApiError;
    } catch {
      parsed = null;
    }
    throw new ApiFailure(
      response.status,
      parsed?.error.code ?? "UNKNOWN",
      parsed?.error.message ?? `Something went wrong (${response.status}).`,
    );
  }
  return (await response.json()) as T;
}

export const api = {
  today: () => call<TodayView>("GET", "/today"),
  analyzeMeal: (req: AnalyzeMealRequest) => call<MealDraft>("POST", "/meals/analyze", req),
  logMeal: (req: LogMealRequest) => call<LogMealResponse>("POST", "/meals", req),
  updateMeal: (id: string, req: UpdateMealRequest) => call<Meal>("PATCH", `/meals/${id}`, req),
  deleteMeal: (id: string) => call<{ ok: true }>("DELETE", `/meals/${id}`),
  readWeight: (photo: PhotoInput) => call<WeightReading>("POST", "/weight/read", photo),
  logWeight: (req: LogWeightRequest) => call<LogWeightResponse>("POST", "/weight", req),
  setTarget: (req: SetTargetRequest) => call<{ targetKcal: number }>("PUT", "/target", req),
  profile: () => call<ProfileView>("GET", "/profile"),
  saveProfile: (req: SaveProfileRequest) => call<ProfileView>("PUT", "/profile", req),
  suggest: (about: AboutYou) => call<TargetOptions>("POST", "/profile/suggest", about),
  glowupStatus: () => call<GlowupStatus>("GET", "/glowup"),
  connectGlowup: (req: ConnectGlowupRequest) => call<GlowupStatus>("POST", "/glowup", req),
  disconnectGlowup: () => call<{ ok: true }>("DELETE", "/glowup"),
  syncGlowup: () => call<GlowupStatus>("POST", "/glowup/sync"),
};

/** Unique enough to make a retried tap log once. */
export function requestId(): string
{
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** ISO with the phone's own offset, which is what the 4am rollover needs. */
export function nowWithOffset(date = new Date()): string
{
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, "0");
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    + `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    + `${sign}${pad(offset / 60)}:${pad(offset % 60)}`;
}
