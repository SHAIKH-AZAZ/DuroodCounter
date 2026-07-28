"use client";

import { useMutation } from "@tanstack/react-query";
import { Target } from "lucide-react";
import { useState, type FormEvent } from "react";

import type { Dictionary } from "@/i18n";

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

async function createGoal(body: { target: string; targetDate?: string }) {
  const response = await fetch("/api/v1/me/goals", {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "x-csrf-token": csrfToken(),
    },
    credentials: "same-origin",
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as {
    detail?: string;
    title?: string;
  };
  if (!response.ok) throw new Error(data.detail ?? data.title ?? "Goal could not be created");
  return data;
}

export function GoalForm({ dict }: { dict: Dictionary }) {
  const [created, setCreated] = useState(false);
  const mutation = useMutation({
    mutationFn: createGoal,
    onSuccess: () => setCreated(true),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreated(false);
    const data = new FormData(event.currentTarget);
    mutation.mutate({
      target: String(data.get("target") ?? ""),
      targetDate: String(data.get("targetDate") ?? "") || undefined,
    });
  }

  return (
    <div className="goal-workspace">
      <form className="goal-form surface" onSubmit={submit}>
        <Target aria-hidden="true" size={25} />
        <label>
          <span>{dict.goalAmount}</span>
          <input min={1} name="target" required step={1} type="number" />
        </label>
        <label>
          <span>{dict.goalDate}</span>
          <input name="targetDate" type="date" />
        </label>
        {mutation.error && (
          <div className="form-message form-error" role="alert">
            {mutation.error instanceof Error ? mutation.error.message : dict.authError}
          </div>
        )}
        {created && (
          <div className="form-message form-success" role="status">
            Goal created.
          </div>
        )}
        <button className="button button-primary" disabled={mutation.isPending} type="submit">
          {dict.createGoal}
        </button>
      </form>
      <div className="empty-state">
        <Target aria-hidden="true" size={25} />
        <p>{dict.noGoals}</p>
      </div>
    </div>
  );
}
