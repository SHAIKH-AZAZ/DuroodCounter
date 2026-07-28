import {
  AuthError,
  authProblem,
  requireUser,
} from "@/domain/auth/session";
import { csvValue } from "@/domain/admin/csv";
import { db } from "@/lib/db";
import { problem, requestId } from "@/lib/http";

export const runtime = "nodejs";

const roles = ["SUPER_ADMIN", "ADMIN"] as const;

export async function GET(request: Request) {
  const id = requestId(request);
  try {
    await requireUser(request, roles);
    const type = new URL(request.url).searchParams.get("type") ?? "counts";
    let rows: unknown[][];
    if (type === "users") {
      const users = await db().user.findMany({
        orderBy: { createdAt: "desc" },
        take: 10_000,
        select: {
          id: true,
          email: true,
          name: true,
          country: true,
          role: true,
          status: true,
          emailVerifiedAt: true,
          createdAt: true,
        },
      });
      rows = [
        ["id", "email", "name", "country", "role", "status", "verifiedAt", "createdAt"],
        ...users.map((user) => Object.values(user)),
      ];
    } else if (type === "counts") {
      const counts = await db().userLifetimeCount.findMany({
        orderBy: { total: "desc" },
        take: 10_000,
        include: { user: { select: { email: true, name: true } } },
      });
      rows = [
        ["userId", "email", "name", "total", "updatedAt"],
        ...counts.map((count) => [
          count.userId,
          count.user.email,
          count.user.name,
          count.total,
          count.updatedAt,
        ]),
      ];
    } else {
      return problem(400, "Invalid export", "Choose users or counts.", id);
    }
    return new Response(
      rows.map((row) => row.map(csvValue).join(",")).join("\r\n"),
      {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="${type}.csv"`,
          "cache-control": "no-store",
          "x-request-id": id,
        },
      },
    );
  } catch (error) {
    if (error instanceof AuthError) return authProblem(error, id)!;
    throw error;
  }
}
