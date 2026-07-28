import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

export function requestId(request: Request) {
  return request.headers.get("x-request-id") ?? randomUUID();
}

export function stringifyJson(data: unknown) {
  return JSON.stringify(data, (_, value) =>
    typeof value === "bigint" ? value.toString() : value,
  );
}

export function json(data: unknown, init: ResponseInit = {}) {
  return new Response(stringifyJson(data), {
    ...init,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...init.headers,
    },
  });
}

export function problem(
  status: number,
  title: string,
  detail: string,
  id: string,
  extra: Record<string, unknown> = {},
) {
  return new Response(
    JSON.stringify({
      type: `https://globaldurood.example/problems/${title
        .toLowerCase()
        .replaceAll(" ", "-")}`,
      title,
      status,
      detail,
      requestId: id,
      ...extra,
    }),
    {
      status,
      headers: {
        "content-type": "application/problem+json; charset=utf-8",
        "x-request-id": id,
      },
    },
  );
}

export function inputProblem(error: unknown, id: string) {
  if (error instanceof ZodError) {
    return problem(400, "Invalid request", "Check the submitted fields.", id, {
      errors: error.issues.map(({ path, message }) => ({
        field: path.join("."),
        message,
      })),
    });
  }

  return problem(400, "Invalid request", "The request body is invalid.", id);
}

export async function readJson(request: Request) {
  try {
    return await request.json();
  } catch {
    throw new ZodError([
      {
        code: "custom",
        path: [],
        message: "Expected a JSON request body.",
      },
    ]);
  }
}
