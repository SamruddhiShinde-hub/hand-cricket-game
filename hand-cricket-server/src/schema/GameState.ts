import { Schema, defineTypes } from "@colyseus/schema";

export class GameState extends Schema {
  status: string = "waiting";
  batterId: string = "";
  p1Score: number = 0;
  p2Score: number = 0;
  targetScore: number = 0;
  winnerId: string = "";
}

// THIS IS THE FIX: Explicitly defining the schema without decorators!
defineTypes(GameState, {
  status: "string",
  batterId: "string",
  p1Score: "number",
  p2Score: "number",
  targetScore: "number",
  winnerId: "string",
});
