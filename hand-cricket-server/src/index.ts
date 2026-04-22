import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: "*" } });

interface Player {
  id: string;
  move: number | null;
}
interface Room {
  players: Player[];
  scores: Record<string, number>;
  batter: string;
  innings: number;
  target: number | null;
  status: "waiting" | "playing" | "game_over";
}

const rooms = new Map<string, Room>();

function findOrCreateRoom(): string {
  for (const [id, room] of rooms) {
    if (room.status === "waiting" && room.players.length === 1) return id;
  }
  const id = Math.random().toString(36).substring(2, 8).toUpperCase();
  rooms.set(id, {
    players: [],
    scores: {},
    batter: "",
    innings: 1,
    target: null,
    status: "waiting",
  });
  return id;
}

io.on("connection", (socket) => {
  const roomId = findOrCreateRoom();
  const room = rooms.get(roomId)!;

  room.players.push({ id: socket.id, move: null });
  room.scores[socket.id] = 0;
  socket.join(roomId);

  console.log(
    `✅ ${socket.id} joined room ${roomId} (${room.players.length}/2)`,
  );

  if (room.players.length === 1) {
    socket.emit("waiting", { roomId });
  }

  if (room.players.length === 2) {
    room.batter = room.players[Math.floor(Math.random() * 2)].id;
    room.status = "playing";
    io.to(roomId).emit("game_start", {
      players: room.players.map((p) => p.id),
      batter: room.batter,
      scores: room.scores,
    });
    console.log(`🚀 Game started in ${roomId}, batter: ${room.batter}`);
  }

  socket.on("play_move", ({ move }: { move: number }) => {
    if (room.status !== "playing") return;
    if (move < 1 || move > 6) return;
    const player = room.players.find((p) => p.id === socket.id);
    if (!player || player.move !== null) return;

    player.move = move;
    socket.to(roomId).emit("opponent_moved");

    if (room.players.every((p) => p.move !== null)) {
      const batter = room.players.find((p) => p.id === room.batter)!;
      const bowler = room.players.find((p) => p.id !== room.batter)!;
      const bMove = batter.move!;
      const wMove = bowler.move!;
      const isWicket = bMove === wMove;

      if (!isWicket) room.scores[room.batter] += bMove;
      batter.move = null;
      bowler.move = null;

      io.to(roomId).emit("turn_result", {
        batterMove: bMove,
        bowlerMove: wMove,
        isWicket,
        runsScored: isWicket ? 0 : bMove,
        scores: { ...room.scores },
        batter: room.batter,
      });

      const inningsOver =
        isWicket ||
        (room.innings === 2 &&
          room.target !== null &&
          room.scores[room.batter] >= room.target);

      if (inningsOver) {
        if (room.innings === 1) {
          room.target = room.scores[room.batter] + 1;
          room.innings = 2;
          room.batter = bowler.id;
          io.to(roomId).emit("innings_change", {
            target: room.target,
            newBatter: room.batter,
            scores: room.scores,
          });
        } else {
          room.status = "game_over";
          const [p1, p2] = room.players;
          const winner =
            room.scores[p1.id] > room.scores[p2.id]
              ? p1.id
              : room.scores[p2.id] > room.scores[p1.id]
                ? p2.id
                : "draw";
          io.to(roomId).emit("game_over", { winner, scores: room.scores });
        }
      }
    }
  });

  socket.on("disconnect", () => {
    console.log(`❌ Disconnected: ${socket.id}`);
    if (room.status === "playing") io.to(roomId).emit("opponent_left");
    rooms.delete(roomId);
  });
});

httpServer.listen(2567, () =>
  console.log("🏏 Socket.io server running on http://localhost:2567"),
);
