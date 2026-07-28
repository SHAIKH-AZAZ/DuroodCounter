import { z } from "zod";

const authEmailPayloadSchema = z
  .object({
    userId: z.string().uuid(),
    email: z.string().email().max(254),
    name: z.string().min(1).max(120),
    token: z.string().min(32).max(512),
  })
  .strict();

export type AuthEmailType =
  | "auth.email-verification"
  | "auth.password-reset";

export function authEmailMessage(
  type: AuthEmailType,
  payload: unknown,
  appUrl: string,
) {
  const { email, name, token } = authEmailPayloadSchema.parse(payload);
  const verification = type === "auth.email-verification";
  const url = new URL(
    verification ? "/en/verify-email" : "/en/reset-password",
    appUrl,
  );
  url.searchParams.set("token", token);

  return {
    to: email,
    subject: verification
      ? "Verify your Global Durood Network email"
      : "Reset your Global Durood Network password",
    text: [
      `Assalamu alaikum ${name},`,
      "",
      verification
        ? "Confirm your email to unlock personal counting, goals, badges, and rankings."
        : "Use the secure link below to choose a new password. Completing the reset signs out every existing session.",
      "",
      url.toString(),
      "",
      verification
        ? "This verification link expires in 24 hours."
        : "This password reset link expires in one hour.",
      "If you did not request this, you can ignore this email.",
    ].join("\n"),
  };
}

export async function sendAuthEmail(
  type: AuthEmailType,
  payload: unknown,
  idempotencyKey: string,
) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  const appUrl = process.env.AUTH_APP_URL ?? process.env.APP_URL;
  if (!apiKey || !from || !appUrl) {
    throw new Error(
      "RESEND_API_KEY, EMAIL_FROM, and AUTH_APP_URL are required for auth email delivery.",
    );
  }

  const message = authEmailMessage(type, payload, appUrl);
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
      "idempotency-key": idempotencyKey,
      "user-agent": "global-durood-network/0.1",
    },
    body: JSON.stringify({ from, ...message }),
  });
  if (!response.ok) {
    throw new Error(`Email provider rejected the request (${response.status}).`);
  }
}
