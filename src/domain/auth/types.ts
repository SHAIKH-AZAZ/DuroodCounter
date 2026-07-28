import { problem } from "@/lib/http";

export const ROLES = [
  "SUPER_ADMIN",
  "ADMIN",
  "MODERATOR",
  "CONTENT_EDITOR",
  "USER",
] as const;

export type Role = (typeof ROLES)[number];

export type AuthUser = {
  id: string;
  sessionId: string;
  role: Role;
  verified: boolean;
  mfa: boolean;
};

export class AuthError extends Error {
  constructor(
    readonly status: number,
    readonly title: string,
    readonly detail: string,
  ) {
    super(detail);
    this.name = "AuthError";
  }
}

export function authProblem(error: unknown, id: string) {
  return error instanceof AuthError
    ? problem(error.status, error.title, error.detail, id)
    : null;
}
