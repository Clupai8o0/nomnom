import { JoinWaitlistRequest } from "@/lib/contract";
import { jsonRoute } from "@/lib/server/http";
import { getWaitlist, joinWaitlist } from "@/lib/services/waitlist";

export const GET = jsonRoute(null, getWaitlist);
export const POST = jsonRoute(JoinWaitlistRequest, joinWaitlist);
