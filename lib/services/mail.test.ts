import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { codeMail, mailEnabled, resetMail, sendMail } from "./mail";
import { sendResetPassword } from "./auth";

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
  it("builds a code email with its lifetime and password recovery link", () => {
    const mail = codeMail("000123", "https://nomnom.example/forgot-password");
    expect(mail.subject).toBe("Your nomnom code: 000123");
    expect(mail.text).toContain("000123");
    expect(mail.text).toContain("10 minutes");
    expect(mail.text).toContain("If you didn't make a nomnom account, someone typed your address. Ignore this, or take the account by resetting the password at https://nomnom.example/forgot-password.");
  });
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

  it("builds the reset email", () => {
    expect(resetMail("https://example.com/reset")).toEqual({
      subject: "Reset your nomnom password",
      text: "Tap to choose a new password:\n\nhttps://example.com/reset\n\nThe link works for one hour. If you didn't ask for this, ignore this email and your password stays the same.",
    });
  });
});

describe("auth mail", () => {
  const user = { email: "owner@example.com" };
  const url = "https://nomnom.example/api/auth/reset-password/private-token?callbackURL=%2Freset-password";

  it("sends the reset token only to the web page, whatever redirect was asked for", async () => {
    await sendResetPassword({ user, url: "https://nomnom.example/api/auth/reset-password/private-token?callbackURL=nomnom%3A%2F%2Fcollect" });
    const link = new URL(JSON.parse(fetchMail.mock.calls[0][1].body).text.split("\n\n")[1]);
    expect(link.origin + link.pathname).toBe("https://nomnom.example/api/auth/reset-password/private-token");
    expect(link.searchParams.get("callbackURL")).toBe("/reset-password");
  });

  it("sends reset mail and refuses it when mail is off", async () => {
    await sendResetPassword({ user, url });
    expect(JSON.parse(fetchMail.mock.calls[0][1].body)).toMatchObject(resetMail(url));
    vi.stubEnv("RESEND_API_KEY", "");
    await expect(sendResetPassword({ user, url })).rejects.toThrow();
  });
});
