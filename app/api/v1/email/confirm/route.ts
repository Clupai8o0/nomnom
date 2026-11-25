import { ConfirmEmailRequest } from "@/lib/contract";
import { jsonRoute } from "@/lib/server/http";
import { confirmEmailCode } from "@/lib/services/email-code";

export const POST = jsonRoute(ConfirmEmailRequest, confirmEmailCode);
