import { WebSocket, WebSocketServer } from "ws";
import type { Server } from "node:http";
import type { InferSelectModel } from "drizzle-orm";
import { matches } from "../db/schema.js";

export type Match = InferSelectModel<typeof matches>;

type ServerMessage =
  | { type: "welcome" }
  | { type: "match_created"; data: Match };

function sendJson(socket: WebSocket, payload: ServerMessage): void {
  if (socket.readyState !== WebSocket.OPEN) {
    return;
  }
  socket.send(JSON.stringify(payload));
}

function broadcast(wss: WebSocketServer, payload: ServerMessage): void {
  for (const client of wss.clients) {
    if (client.readyState !== WebSocket.OPEN) {
      continue;
    }

    client.send(JSON.stringify(payload));
  }
}

export function attachWebSocketServer(server: Server): {
  broadcastMatchCreated: (match: Match) => void;
} {
  const wss = new WebSocketServer({
    server,
    path: "/ws",
    maxPayload: 1024 * 1024,
  });

  wss.on("connection", (socket) => {
    console.log(`WebSocket client connected (clients: ${wss.clients.size})`);
    sendJson(socket, { type: "welcome" });

    socket.on("error", console.error);
    socket.on("close", () => {
      console.log(`WebSocket client disconnected (clients: ${wss.clients.size})`);
    });
  });

  function broadcastMatchCreated(match: Match): void {
    console.log(`Broadcasting match_created (clients: ${wss.clients.size})`);
    broadcast(wss, { type: "match_created", data: match });
  }

  return { broadcastMatchCreated };
}
