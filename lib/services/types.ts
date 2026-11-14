export type { IsoDate } from "@/lib/contract";

/** Resolved once per request; services do not know how the user signed in. */
export interface Actor {
  userId: string;
  timezone: string;
  dayRolloverHour: number;
}
