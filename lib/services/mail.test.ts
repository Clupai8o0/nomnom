import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mailEnabled, resetMail, sendMail, verificationMail } from "./mail";
import { sendResetPassword, sendVerificationEmail } from "./auth";

const fetchMail = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMail);
  vi.stubEnv("RESEND_API_KEY", "  resend-key  ");
  vi.stubEnv("MAIL_FROM", "  nomnom <hello@example.com>  ");
  fetchMail.mockReset().mockResolvedValue(new Response(null, { status: 200 }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("mail", () => {
  it.each(["RESEND_API_KEY", "MAIL_FROM"])("stays off with a blank %s", async (key) => {
    vi.stubEnv(key, "  ");
    expect(mailEnabled()).toBe(false);
    await expect(sendMail({ to: "owner@example.com", subject: "Hello", text: "Hi" })).rejects.toThrow();
    expect(fetchMail).not.toHaveBeenCalled();
  });

  it("sends the trimmed credentials and plain text with a ten-second deadline", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    expect(mailEnabled()).toBe(true);
    await sendMail({ to: "owner@example.com", subject: "Hello", text: "Hi" });
    const [url, request] = fetchMail.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(request).toMatchObject({ method: "POST", headers: { Authorization: "Bearer resend-key", "Content-Type": "application/json" }, signal: expect.any(AbortSignal) });
    expect(JSON.parse(request.body)).toEqual({ from: "nomnom <hello@example.com>", to: ["owner@example.com"], subject: "Hello", text: "Hi" });
    expect(timeout).toHaveBeenCalledWith(10_000);
  });

  it("rejects a Resend error without exposing its body", async () => {
    fetchMail.mockResolvedValue(new Response("private response", { status: 429 }));
    await expect(sendMail({ to: "owner@example.com", subject: "Hello", text: "Hi" })).rejects.toThrow("Email delivery failed");
  });

  it("sanitizes network errors before they can reach auth logging", async () => {
    fetchMail.mockRejectedValue(new Error("private URL or message body"));
    await expect(sendMail({ to: "owner@example.com", subject: "Hello", text: "Hi" })).rejects.toThrow(/^Email delivery failed\.$/);
  });

  it("builds the requested short emails", () => {
    expect(verificationMail("https://example.com/verify")).toEqual({
      subject: "Confirm your email for nomnom",
      text: "Tap to confirm this is your email:\n\nhttps://example.com/verify\n\nIf you didn't make a nomnom account, ignore this email.",
    });
    expect(resetMail("https://example.com/reset")).toEqual({
      subject: "Reset your nomnom password",
      text: "Tap to choose a new password:\n\nhttps://example.com/reset\n\nThe link works for one hour. If you didn't ask for this, ignore this email and your password stays the same.",
    });
  });
});

describe("auth mail", () => {
  const user = { email: "owner@example.com" };
  const url = "https://nomnom.example/api/auth/verify-email?token=private-token&callbackURL=nomnom%3A%2F%2F";

  it("rewrites only the verification callback to /verified", async () => {
    await sendVerificationEmail({ user, url });
    const message = JSON.parse(fetchMail.mock.calls[0][1].body);
    const link = new URL(message.text.split("\n\n")[1]);
    expect(link.origin + link.pathname).toBe("https://nomnom.example/api/auth/verify-email");
    expect(link.searchParams.get("token")).toBe("private-token");
    expect(link.searchParams.get("callbackURL")).toBe("/verified");
  });

  it("skips verification delivery when mail is off", async () => {
    vi.stubEnv("MAIL_FROM", "");
    await expect(sendVerificationEmail({ user, url })).resolves.toBeUndefined();
    expect(fetchMail).not.toHaveBeenCalled();
  });

  it("catches verification delivery failures with a private, short log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMail.mockRejectedValue(new Error(`${url} ${user.email}`));
    await expect(sendVerificationEmail({ user, url })).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledExactlyOnceWith("Verification email delivery failed.");
  });

  it("sends reset mail and refuses it when mail is off", async () => {
    await sendResetPassword({ user, url });
    expect(JSON.parse(fetchMail.mock.calls[0][1].body)).toMatchObject(resetMail(url));
    vi.stubEnv("RESEND_API_KEY", "");
    await expect(sendResetPassword({ user, url })).rejects.toThrow();
  });
});
