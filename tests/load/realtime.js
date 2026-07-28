import { check } from "k6";
import ws from "k6/ws";

const baseUrl = (__ENV.BASE_URL || "http://localhost:3000").replace(
  /^http/,
  "ws",
);

export const options = {
  vus: Number(__ENV.CONNECTIONS || 10),
  duration: __ENV.DURATION || "30s",
  thresholds: {
    checks: ["rate==1"],
  },
};

export default function () {
  let snapshotSeen = false;
  const response = ws.connect(`${baseUrl}/api/v1/realtime`, {}, (socket) => {
    socket.on("open", () => {
      socket.send(
        JSON.stringify({
          type: "join",
          actorId: `load-${__VU}`,
        }),
      );
    });
    socket.on("message", (raw) => {
      const event = JSON.parse(raw);
      if (event.type === "counter.snapshot") snapshotSeen = true;
    });
    socket.setInterval(
      () => socket.send(JSON.stringify({ type: "heartbeat" })),
      20_000,
    );
    socket.setTimeout(() => socket.close(), 25_000);
  });

  check(response, {
    "websocket upgraded": (result) => result?.status === 101,
    "snapshot received": () => snapshotSeen,
  });
}
