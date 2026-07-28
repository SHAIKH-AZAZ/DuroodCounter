import { experimental_upgradeWebSocket } from "@vercel/functions";
import type { RawData } from "ws";

import { AuthError, authProblem, optionalUser } from "@/domain/auth/session";
import { readAnonymousId } from "@/domain/counting/security";
import {
  pollingSnapshot,
  presenceCount,
  realtimeCounterSnapshot,
  touchPresence,
} from "@/domain/counting/realtime";
import { json, requestId, stringifyJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isOpen(socket: { readyState: number }) {
  return socket.readyState === 1;
}

export async function GET(request: Request) {
  const id = requestId(request);
  try {
    const user = await optionalUser(request);
    const anonymousId = user ? null : readAnonymousId(request);
    const actorKey = user
      ? `user:${user.id}`
      : anonymousId
        ? `guest:${anonymousId}`
        : `presence:${id}`;
    const wantsUpgrade =
      request.headers.get("upgrade")?.toLowerCase() === "websocket";

    if (
      wantsUpgrade &&
      process.env.NEXT_PUBLIC_REALTIME_ENABLED === "true"
    ) {
      try {
        return await experimental_upgradeWebSocket((socket) => {
          const send = (data: unknown) => {
            if (isOpen(socket)) socket.send(stringifyJson(data));
          };
          const sendCounter = () => {
            void realtimeCounterSnapshot()
              .then((snapshot) =>
                send({ type: "counter.snapshot", ...snapshot }),
              )
              .catch(() => undefined);
          };
          const sendPresence = () => {
            void presenceCount()
              .then((count) =>
                send({
                  type: "presence.snapshot",
                  active: String(count),
                  asOf: new Date().toISOString(),
                }),
              )
              .catch(() => undefined);
          };

          void touchPresence(actorKey).catch(() => undefined);
          sendCounter();
          sendPresence();
          void pollingSnapshot()
            .then(({ counter }) => {
              if (counter.goal) {
                send({ type: "goal.snapshot", goal: counter.goal });
              }
            })
            .catch(() => undefined);

          const counterTimer = setInterval(sendCounter, 1_000);
          const leaderboardTimer = setInterval(
            () =>
              send({
                type: "leaderboard.invalidate",
                asOf: new Date().toISOString(),
              }),
            5_000,
          );
          const presenceTimer = setInterval(sendPresence, 10_000);
          const goalTimer = setInterval(() => {
            void pollingSnapshot()
              .then(({ counter }) =>
                send({ type: "goal.snapshot", goal: counter.goal }),
              )
              .catch(() => undefined);
          }, 30_000);
          for (const timer of [
            counterTimer,
            leaderboardTimer,
            presenceTimer,
            goalTimer,
          ]) {
            timer.unref();
          }

          socket.on("message", (message: RawData) => {
            try {
              const parsed = JSON.parse(message.toString()) as { type?: string };
              if (parsed.type === "heartbeat") {
                void touchPresence(actorKey).catch(() => undefined);
              }
            } catch {
              socket.close(1003, "Invalid message");
            }
          });
          socket.on("close", () => {
            clearInterval(counterTimer);
            clearInterval(leaderboardTimer);
            clearInterval(presenceTimer);
            clearInterval(goalTimer);
          });
        });
      } catch {
        // The client will receive a complete polling snapshot and reconnect.
      }
    }

    return json(
      {
        transport: "polling",
        reconnect: true,
        pollAfterMs: 2_000,
        ...(await pollingSnapshot()),
      },
      {
        headers: {
          "x-request-id": id,
          "cache-control": "public, s-maxage=2, stale-while-revalidate=4",
        },
      },
    );
  } catch (error) {
    if (error instanceof AuthError) return authProblem(error, id)!;
    throw error;
  }
}
