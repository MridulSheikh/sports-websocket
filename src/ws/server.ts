import { WebSocket, WebSocketServer } from "ws";
import type { Server } from "node:http";
import type { InferSelectModel } from "drizzle-orm";
import { matches } from "../db/schema.js";
import { wsArcject } from "../arcjet.js";

export type Match = InferSelectModel<typeof matches>;
type AliveSocket = WebSocket & { isAlive: boolean };
const HEARTBEAT_INTERVAL_MS = 30_000;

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
    sendJson(client, payload);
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

  wss.on("connection", async (socket, req) => {

    if(wsArcject){
      try{
        const decision = await wsArcject.protect(req);
        
        if(decision.isDenied()){
          const code = decision.reason. isRateLimit() ? 1013 : 1008;
          const reason = decision.reason.isRateLimit() ? 'Rate limit exceeded': 'Access denied';
          socket.close(code, reason);
        }
      }catch(e){
        console.error('WS connection error', e)
        socket.close(1011, 'Server security error')
        return;
      }
    }

    const client = socket as AliveSocket;
    client.isAlive = true;

    client.on("pong", () => {
      client.isAlive = true;
    });

    sendJson(socket, { type: "welcome" });

    socket.on("error", console.error);
    socket.on("close", () => {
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
    broadcast(wss, { type: "match_created", data: match });
  }

  return { broadcastMatchCreated };
}
