import { DeleteAccountRequest } from "@/lib/contract";
import { jsonRoute } from "@/lib/server/http";
import { deleteAccount } from "@/lib/services/account";

export const DELETE = jsonRoute(DeleteAccountRequest, deleteAccount);
