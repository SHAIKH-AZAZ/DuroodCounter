"use client";

import { useMutation } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { useState, type FormEvent } from "react";

import type { Dictionary } from "@/i18n";

type RecoveryMode = "forgot-password" | "reset-password" | "verify-email";

async function recover(
  mode: RecoveryMode,
  body: Record<string, string>,
) {
  const response = await fetch(`/api/v1/auth/${mode}`, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
    },
    credentials: "same-origin",
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as {
    detail?: string;
    title?: string;
  };
  if (!response.ok) throw new Error(data.detail ?? data.title ?? "Request failed");
  return data;
}

export function RecoveryForm({
  mode,
  token,
  dict,
}: {
  mode: RecoveryMode;
  token?: string;
  dict: Dictionary;
}) {
  const [complete, setComplete] = useState(false);
  const mutation = useMutation({
    mutationFn: (body: Record<string, string>) => recover(mode, body),
    onSuccess: () => setComplete(true),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(
      [...new FormData(event.currentTarget)].map(([key, value]) => [
        key,
        String(value),
      ]),
    );
    if (token) data.token = token;
    mutation.mutate(data);
  }

  return (
    <form className="auth-card surface" onSubmit={submit}>
      {mode === "forgot-password" ? (
        <label>
          <span>{dict.email}</span>
          <input autoComplete="email" name="email" required type="email" />
        </label>
      ) : mode === "reset-password" ? (
        <label>
          <span>{dict.password}</span>
          <input
            autoComplete="new-password"
            minLength={12}
            name="password"
            required
            type="password"
          />
          <small>{dict.passwordHint}</small>
        </label>
      ) : (
        <p className="panel-copy">
          Confirm this email address to unlock personal counting and rankings.
        </p>
      )}
      {mutation.error && (
        <div className="form-message form-error" role="alert">
          {mutation.error instanceof Error ? mutation.error.message : dict.authError}
        </div>
      )}
      {complete && (
        <div className="form-message form-success" role="status">
          {mode === "forgot-password"
            ? "If that account exists, a reset link has been sent."
            : mode === "reset-password"
              ? "Password reset. You can now log in."
              : "Email verified. You can now log in."}
        </div>
      )}
      <button className="button button-primary" disabled={mutation.isPending} type="submit">
        {mode === "forgot-password"
          ? "Send reset link"
          : mode === "reset-password"
            ? "Reset password"
            : "Verify email"}
        <ArrowRight aria-hidden="true" size={16} />
      </button>
    </form>
  );
}
