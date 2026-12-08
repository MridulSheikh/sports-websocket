import { WebSocket, WebSocketServer } from "ws";
import type { RawData } from "ws";
import type { Server } from "node:http";
import type { InferSelectModel } from "drizzle-orm";
import { commentary, matches } from "../db/schema.js";
import { wsArcject } from "../arcjet.js";

export type Match = InferSelectModel<typeof matches>;
export type Commentary = InferSelectModel<typeof commentary>;
export type SubscribedSocket = WebSocket & { subscriptions: Set<string> };
type AliveSocket = SubscribedSocket & { isAlive: boolean };
const HEARTBEAT_INTERVAL_MS = 30_000;
const matchSubscribers = new Map<string, Set<SubscribedSocket>>();

export type ServerMessage =
  | { type: "welcome" }
  | { type: "match_created"; data: Match }
  | { type: "commentary"; data: Commentary }
  | { type: "error"; message: string }
  | { type: "subscribe"; messageId: string }
  | { type: "unsubscribed"; matchId: string };

type ClientMessage = {
  type: "subscribe" | "unsubscribe";
  matchId: string;
};

function isClientMessage(value: unknown): value is ClientMessage {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const message = value as Record<string, unknown>;
  return (
    (message.type === "subscribe" || message.type === "unsubscribe") &&
    typeof message.matchId === "string" &&
    message.matchId.length > 0
  );
}

export function subscribe(matchId: string, socket: SubscribedSocket): void {
  if (!matchSubscribers.has(matchId)) {
    matchSubscribers.set(matchId, new Set<SubscribedSocket>());
  }

  matchSubscribers.get(matchId)?.add(socket);
  socket.subscriptions.add(matchId);
}

export function unsubscribe(matchId: string, socket: SubscribedSocket): void {
  const subscribers = matchSubscribers.get(matchId);
  socket.subscriptions.delete(matchId);

  if (!subscribers) return;

  subscribers.delete(socket);

  if (subscribers.size === 0) {
    matchSubscribers.delete(matchId);
  }
}

export function cleanupSubscription(socket: SubscribedSocket): void {
  for (const matchId of [...socket.subscriptions]) {
    unsubscribe(matchId, socket);
  }
}

function sendJson(socket: WebSocket, payload: ServerMessage): void {
  if (socket.readyState !== WebSocket.OPEN) {
    return;
  }
  socket.send(JSON.stringify(payload));
}

function broadcastToAll(wss: WebSocketServer, payload: ServerMessage): void {
  for (const client of wss.clients) {
    sendJson(client, payload);
  }
}

export function broadcastToMatch(
  matchId: string,
  payload: ServerMessage,
): void {
  const subscribers = matchSubscribers.get(matchId);
  if (!subscribers || subscribers.size === 0) return;

  const message = JSON.stringify(payload);

  for (const client of subscribers) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  }
}

export function handleMessage(socket: SubscribedSocket, data: RawData): void {
  let message: unknown;

  try {
    message = JSON.parse(data.toString());
  } catch {
    sendJson(socket, { type: "error", message: "Invalid JSON" });
    return;
  }

  if (!isClientMessage(message)) {
    sendJson(socket, { type: "error", message: "Invalid message" });
    return;
  }

  if (message.type === "subscribe") {
    subscribe(message.matchId, socket);
    sendJson(socket, { type: "subscribe", messageId: message.matchId });
    return;
  }

  if (message.type === "unsubscribe") {
    unsubscribe(message.matchId, socket);
    socket.subscriptions.delete(message.matchId);
    sendJson(socket, { type: "unsubscribed", matchId: message.matchId });
  }
}

export function attachWebSocketServer(server: Server): {
  broadcastMatchCreated: (match: Match) => void;
  broadcastCommentary: (matchId: string, comment: Commentary) => void;
} {
  const wss = new WebSocketServer({
    server,
    path: "/ws",
    maxPayload: 1024 * 1024,
  });

  wss.on("connection", async (socket, req) => {
    if (wsArcject) {
      try {
        const decision = await wsArcject.protect(req);

        if (decision.isDenied()) {
          const code = decision.reason.isRateLimit() ? 1013 : 1008;
          const reason = decision.reason.isRateLimit()
            ? "Rate limit exceeded"
            : "Access denied";
          socket.close(code, reason);
          return;
        }
      } catch (e) {
        console.error("WS connection error", e);
        socket.close(1011, "Server security error");
        return;
      }
    }

    const client = socket as AliveSocket;
    client.isAlive = true;
    client.subscriptions = new Set();

    client.on("pong", () => {
      client.isAlive = true;
    });

    sendJson(socket, { type: "welcome" });

    client.on("message", (data) => {
      handleMessage(client, data);
    });

    client.on("error", (error) => {
      console.error("WebSocket client error", error);
    });
    client.on("close", () => {
      cleanupSubscription(client);
      console.log(
        `WebSocket client disconnected (clients: ${wss.clients.size})`,
      );
    });
  });

  const heartbeatInterval = setInterval(() => {
    for (const socket of wss.clients) {
      const client = socket as AliveSocket;

      if (client.readyState !== WebSocket.OPEN) {
        continue;
      }

      if (!client.isAlive) {
        client.terminate();
        continue;
      }

      client.isAlive = false;
      client.ping();
    }
  }, HEARTBEAT_INTERVAL_MS);
  heartbeatInterval.unref();

  wss.on("close", () => {
    clearInterval(heartbeatInterval);
  });

  function broadcastMatchCreated(match: Match): void {
    console.log(`Broadcasting match_created (clients: ${wss.clients.size})`);
    broadcastToAll(wss, { type: "match_created", data: match });
  }

  function broadcastCommentary(matchId: string, comment: Commentary): void {
    broadcastToMatch(matchId, { type: "commentary", data: comment });
  }

  return { broadcastMatchCreated, broadcastCommentary };
}
