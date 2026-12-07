import express from "express";
import { matchesRouter } from "./routes/matches.js";

const app = express();
const port = 8000;

app.use(express.json());

app.get("/", (_req, res) => {
  res.send("Welcome to the server!");
});

app.use("/matches", matchesRouter);

app.listen(port, () => {
  console.log(`Server is running at http://localhost:${port}`);
});