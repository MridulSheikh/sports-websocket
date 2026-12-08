import express from "express";
import { matchesRouter } from "./routes/matches.js";
import http from "http"
import { attachWebSocketServer } from "./ws/server.js";
import { securityMiddleWare } from "./arcjet.js";
import { commentaryRouter } from "./routes/commentary.js";

const PORT = Number(process.env.PORT || 8000);
const HOST = process.env.HOST || '0.0.0.0';

const app = express();
const server = http.createServer(app);

app.use(express.json());

app.get("/", (_req, res) => {
  res.send("Welcome to the server!");
});

app.use(securityMiddleWare())

app.use("/matches", matchesRouter);
app.use("/matches/:id/commentary", commentaryRouter)

const {broadcastMatchCreated, broadcastCommentary} = attachWebSocketServer(server);
app.locals.broadcastMatchCreated = broadcastMatchCreated;
app.locals.broadcastCommentary = broadcastCommentary;

server.listen(PORT,HOST, () => {
  const baseUrl = HOST === '0.0.0.0' ? `http://localhost:${PORT}`:`http://${HOST}:${PORT}`;
  console.log(`Server is running at ${baseUrl}`);
  console.log(`WebSocket Server is runnign on ${baseUrl.replace('http', 'ws')}/ws`)
});