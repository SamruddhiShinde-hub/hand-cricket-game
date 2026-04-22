import { Room, Client } from "colyseus";
import { GameState } from "../schema/GameState";

// @ts-ignore - Type compatibility issue with Colyseus 0.17.x
export class CricketRoom extends Room<GameState> {
  maxClients = 2;
  private moves: Map<string, number> = new Map();
  private p1Id: string = "";
  private p2Id: string = "";

  onCreate(options: any) {
    this.setState(new GameState());

    this.onMessage("play_move", (client, message: { move: number }) => {
      if (this.state.status !== "playing") return;

      this.moves.set(client.sessionId, message.move);

      if (this.moves.size === 2) {
        this.resolveTurn();
      }
    });
  }

  onJoin(client: Client, options: any) {
    console.log(client.sessionId, "joined!");

    if (!this.p1Id) {
      this.p1Id = client.sessionId;
    } else {
      this.p2Id = client.sessionId;
      // Start the game! Player 1 bats first.
      this.state.status = "playing";
      this.state.batterId = this.p1Id;
    }
  }

  resolveTurn() {
    const p1Move = this.moves.get(this.p1Id)!;
    const p2Move = this.moves.get(this.p2Id)!;

    let isWicket = p1Move === p2Move;
    let runsScored = 0;

    if (!isWicket) {
      runsScored = this.state.batterId === this.p1Id ? p1Move : p2Move;
      if (this.state.batterId === this.p1Id) this.state.p1Score += runsScored;
      if (this.state.batterId === this.p2Id) this.state.p2Score += runsScored;
    }

    // Check Win Conditions
    let isGameOver = false;
    if (this.state.targetScore > 0) {
      const chasingScore =
        this.state.batterId === this.p1Id
          ? this.state.p1Score
          : this.state.p2Score;
      if (chasingScore >= this.state.targetScore) {
        this.state.winnerId = this.state.batterId;
        this.state.status = "game_over";
        isGameOver = true;
      }
    }

    if (isWicket && !isGameOver) {
      if (this.state.targetScore === 0) {
        // First innings over, set target and swap batters
        this.state.targetScore = this.state.p1Score + 1;
        this.state.batterId = this.p2Id; // P2's turn to bat
      } else {
        // Second innings over, chasing team failed
        this.state.winnerId =
          this.state.batterId === this.p1Id ? this.p2Id : this.p1Id;
        this.state.status = "game_over";
      }
    }

    // Broadcast the result to both clients for animations
    this.broadcast("turn_result", {
      p1Move,
      p2Move,
      isWicket,
      runsScored,
      batterId: this.state.batterId,
    });

    // Clear moves for the next round
    this.moves.clear();
  }

  onLeave(client: Client, code: number) {
    console.log(client.sessionId, "left with code", code);
    this.broadcast("player_left", { playerId: client.sessionId });
    // Properly disconnect all clients and close the room
    if (this.state.status === "playing") {
      this.state.status = "game_over";
    }
  }
}
