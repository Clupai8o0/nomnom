type MailMessage = { to: string; subject: string; text: string };

export function mailEnabled(): boolean
{
  return Boolean(process.env.RESEND_API_KEY?.trim() && process.env.MAIL_FROM?.trim());
}

export async function sendMail(message: MailMessage): Promise<void>
{
  if (!mailEnabled()) {
    throw new Error("Email delivery is not enabled.");
  }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.MAIL_FROM!.trim(), to: [message.to], subject: message.subject, text: message.text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      throw new Error("Email delivery failed.");
    }
  } catch {
    throw new Error("Email delivery failed.");
  }
}

export function resetMail(url: string): { subject: string; text: string }
{
  return {
    subject: "Reset your nomnom password",
    text: `Tap to choose a new password:\n\n${url}\n\nThe link works for one hour. If you didn't ask for this, ignore this email and your password stays the same.`,
  };
}

export function codeMail(code: string, forgotUrl: string): { subject: string; text: string }
{
  return {
    subject: `Your nomnom code: ${code}`,
    text: `Your nomnom code is ${code}. It works for 10 minutes.\n\nIf you didn't make a nomnom account, someone typed your address. Ignore this, or take the account by resetting the password at ${forgotUrl}.`,
  };
}
