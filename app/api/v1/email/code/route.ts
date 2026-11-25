import { jsonRoute } from "@/lib/server/http";
import { sendEmailCode } from "@/lib/services/email-code";

export const POST = jsonRoute(null, sendEmailCode);
