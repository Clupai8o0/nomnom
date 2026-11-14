import { PhotoInput } from "@/lib/contract";
import { jsonRoute } from "@/lib/server/http";
import { readWeight } from "@/lib/services/weight";

export const maxDuration = 60;
export const POST = jsonRoute(PhotoInput, readWeight);
