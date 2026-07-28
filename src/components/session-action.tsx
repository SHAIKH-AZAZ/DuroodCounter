"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";

import type { Dictionary, Locale } from "@/i18n";

function csrfToken() {
  return decodeURIComponent(
    document.cookie
      .split("; ")
      .find((item) => item.startsWith("csrf_token="))
      ?.split("=")
      .slice(1)
      .join("=") ?? "",
  );
}

async function hasSession() {
  const response = await fetch("/api/v1/me", {
    headers: { accept: "application/json" },
    credentials: "same-origin",
  });
  return response.ok;
}

async function logout() {
  const response = await fetch("/api/v1/auth/logout", {
    method: "POST",
    headers: { "x-csrf-token": csrfToken() },
    credentials: "same-origin",
  });
  if (!response.ok && response.status !== 401) throw new Error("Logout failed");
}

export function SessionAction({
  locale,
  dict,
  mobile = false,
}: {
  locale: Locale;
  dict: Dictionary;
  mobile?: boolean;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useQuery({
    queryKey: ["session-present"],
    queryFn: hasSession,
    staleTime: 30_000,
  });
  const mutation = useMutation({
    mutationFn: logout,
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      router.push(`/${locale}`);
      router.refresh();
    },
  });

  if (!session.data) {
    return (
      <Link
        className={`button ${mobile ? "button-primary" : "button-quiet header-login"}`}
        href={`/${locale}/login`}
      >
        {dict.login}
      </Link>
    );
  }

  return (
    <button
      className={`button ${mobile ? "button-primary" : "button-quiet header-login"}`}
      disabled={mutation.isPending}
      onClick={() => mutation.mutate()}
      type="button"
    >
      {dict.logout}
    </button>
  );
}
