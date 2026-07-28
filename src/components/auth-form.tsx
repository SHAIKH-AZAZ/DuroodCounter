"use client";

import { useMutation } from "@tanstack/react-query";
import { ArrowRight, Mail } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import {
  localeNames,
  locales,
  type Dictionary,
  type Locale,
} from "@/i18n";

type AuthMode = "login" | "register";

type Problem = {
  title?: string;
  detail?: string;
  errors?: Record<string, string[] | string>;
};

async function authenticate(mode: AuthMode, body: Record<string, string>) {
  const response = await fetch(`/api/v1/auth/${mode}`, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
    },
    credentials: "same-origin",
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as Problem;
  if (!response.ok) throw new Error(data.detail ?? data.title ?? "Authentication failed");
  return data;
}

export function AuthForm({
  mode,
  locale,
  dict,
}: {
  mode: AuthMode;
  locale: Locale;
  dict: Dictionary;
}) {
  const router = useRouter();
  const [success, setSuccess] = useState(false);
  const mutation = useMutation({
    mutationFn: (body: Record<string, string>) => authenticate(mode, body),
    onSuccess: () => {
      setSuccess(true);
      window.setTimeout(() => {
        router.push(`/${locale}/dashboard`);
        router.refresh();
      }, 500);
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const body = Object.fromEntries(
      Object.entries(values)
        .map(([key, value]) => [key, String(value).trim()])
        .filter(([, value]) => value !== ""),
    );
    if (mode === "register") body.language = locale.toUpperCase();
    mutation.mutate(body);
  }

  const isLogin = mode === "login";

  return (
    <div className="auth-card surface">
      <a
        className="button google-button"
        href={`/api/v1/auth/google/start?locale=${locale}`}
      >
        <span aria-hidden="true">G</span>
        {dict.continueWithGoogle}
      </a>

      <div className="form-divider">
        <span>{dict.orEmail}</span>
      </div>

      <form onSubmit={submit}>
        {!isLogin && (
          <label>
            <span>{dict.name}</span>
            <input autoComplete="name" name="name" required />
          </label>
        )}
        <label>
          <span>{dict.email}</span>
          <input
            autoComplete="email"
            inputMode="email"
            name="email"
            required
            type="email"
          />
        </label>
        <label>
          <span>{dict.password}</span>
          <input
            aria-describedby="password-hint"
            autoComplete={isLogin ? "current-password" : "new-password"}
            minLength={isLogin ? undefined : 12}
            name="password"
            required
            type="password"
          />
          {!isLogin && <small id="password-hint">{dict.passwordHint}</small>}
        </label>

        {isLogin && (
          <label>
            <span>Admin verification code (if required)</span>
            <input
              autoComplete="one-time-code"
              inputMode="numeric"
              maxLength={6}
              name="totp"
              pattern="[0-9]{6}"
            />
          </label>
        )}

        {!isLogin && (
          <div className="field-grid">
            <label>
              <span>{dict.countryField}</span>
              <select defaultValue="" name="country" required>
                <option disabled value="">
                  —
                </option>
                <option value="IN">India</option>
                <option value="PK">Pakistan</option>
                <option value="BD">Bangladesh</option>
                <option value="SA">Saudi Arabia</option>
                <option value="AE">United Arab Emirates</option>
                <option value="GB">United Kingdom</option>
                <option value="US">United States</option>
                <option value="OTHER">Other</option>
              </select>
            </label>
            <label>
              <span>{dict.languageField}</span>
              <select defaultValue={locale} disabled>
                {locales.map((item) => (
                  <option key={item} value={item}>
                    {localeNames[item]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{dict.cityOptional}</span>
              <input autoComplete="address-level2" name="city" />
            </label>
            <label>
              <span>{dict.phoneOptional}</span>
              <input autoComplete="tel" inputMode="tel" name="phone" type="tel" />
            </label>
          </div>
        )}

        {mutation.error && (
          <div className="form-message form-error" role="alert">
            {mutation.error instanceof Error
              ? mutation.error.message
              : dict.authError}
          </div>
        )}
        {success && (
          <div className="form-message form-success" role="status">
            {dict.authSuccess}
          </div>
        )}

        <button
          className="button button-primary submit-button"
          disabled={mutation.isPending || success}
          type="submit"
        >
          {mutation.isPending
            ? isLogin
              ? dict.signingIn
              : dict.creatingAccount
            : isLogin
              ? dict.login
              : dict.register}
          <ArrowRight aria-hidden="true" size={16} />
        </button>

        {isLogin && (
          <Link className="forgot-link" href={`/${locale}/forgot-password`}>
            Forgot password?
          </Link>
        )}
      </form>

      <div className="auth-switch">
        <Mail aria-hidden="true" size={17} />
        <span>{isLogin ? dict.needAccount : dict.haveAccount}</span>
        <Link href={`/${locale}/${isLogin ? "register" : "login"}`}>
          {isLogin ? dict.register : dict.login}
        </Link>
      </div>
    </div>
  );
}
