import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { expo } from "@better-auth/expo";
import { authDb } from "@/lib/auth-db";
import { baseUrl } from "@/lib/site";

export const auth = betterAuth({
  baseURL: baseUrl(),
  secret: process.env.BETTER_AUTH_SECRET,
  database: prismaAdapter(authDb, { provider: "postgresql", transaction: true }),
  trustedOrigins: ["nomnom://", ...(process.env.NODE_ENV !== "production" ? ["exp://", "exp://**"] : [])],
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 12,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 90,
    updateAge: 60 * 60 * 24,
  },
  user: {
    additionalFields: {
      timezone: { type: "string", input: false },
      dayRolloverHour: { type: "number", input: false },
    },
  },
  plugins: [expo()],
});

export type Session = typeof auth.$Infer.Session;
