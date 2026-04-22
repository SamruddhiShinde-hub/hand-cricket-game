"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import { io, Socket } from "socket.io-client";

type Phase =
  | "MODE_SELECT"
  | "CONNECTING"
  | "WAITING"
  | "PLAYING"
  | "GAME_OVER";
type Mode = "COMPUTER" | "FRIEND" | null;

const LOCAL_PLAYER_ID = "you";
const COMPUTER_ID = "computer";
const MOVE_TIMEOUT_SECONDS = 3;

export default function HandCricket() {
  const socketRef = useRef<Socket | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [phase, setPhase] = useState<Phase>("MODE_SELECT");
  const [sessionId, setSessionId] = useState("");
  const [batter, setBatter] = useState("");
  const [scores, setScores] = useState<Record<string, number>>({});
  const [target, setTarget] = useState<number | null>(null);
  const [winner, setWinner] = useState("");
  const [message, setMessage] = useState("Choose a mode to start.");
  const [lastTurn, setLastTurn] = useState<{
    batterMove: number;
    bowlerMove: number;
  } | null>(null);
  const [hasMoved, setHasMoved] = useState(false);
  const [innings, setInnings] = useState(1);
  const [countdown, setCountdown] = useState<number | null>(null);

  const startComputerGame = () => {
    setMode("COMPUTER");
    setPhase("PLAYING");
    setSessionId(LOCAL_PLAYER_ID);
    setBatter(LOCAL_PLAYER_ID);
    setScores({ [LOCAL_PLAYER_ID]: 0, [COMPUTER_ID]: 0 });
    setTarget(null);
    setWinner("");
    setMessage("Game on! Choose a number.");
    setLastTurn(null);
    setHasMoved(false);
    setInnings(1);
  };

  const startFriendGame = () => {
    setMode("FRIEND");
    setPhase("CONNECTING");
    setSessionId("");
    setBatter("");
    setScores({});
    setTarget(null);
    setWinner("");
    setMessage("Connecting...");
    setLastTurn(null);
    setHasMoved(false);
    setInnings(1);
  };

  const finishComputerGame = useCallback((finalScores: Record<string, number>) => {
    const userScore = finalScores[LOCAL_PLAYER_ID] ?? 0;
    const computerScore = finalScores[COMPUTER_ID] ?? 0;

    if (userScore === computerScore) {
      setWinner("draw");
    } else {
      setWinner(userScore > computerScore ? LOCAL_PLAYER_ID : COMPUTER_ID);
    }

    setPhase("GAME_OVER");
  }, []);

  useEffect(() => {
    if (mode !== "FRIEND") return;

    const socket = io("http://localhost:2567");
    socketRef.current = socket;

    socket.on("connect", () => {
      console.log("✅ Connected:", socket.id);
      setSessionId(socket.id ?? "");
    });

    socket.on("waiting", () => {
      setPhase("WAITING");
      setMessage("Waiting for opponent — open another tab!");
    });

    socket.on("game_start", ({ batter, scores }) => {
      setBatter(batter);
      setScores(scores);
      setHasMoved(false);
      setPhase("PLAYING");
      setMessage("Game on! Choose a number.");
    });

    socket.on("opponent_moved", () => {
      setMessage("Opponent chose! Waiting for reveal...");
    });

    socket.on(
      "turn_result",
      ({ batterMove, bowlerMove, isWicket, runsScored, scores, batter }) => {
        setLastTurn({ batterMove, bowlerMove });
        setScores(scores);
        setBatter(batter);
        setHasMoved(false);
        setMessage(
          isWicket ? "💥 WICKET! Same number!" : `+${runsScored} runs!`,
        );
      },
    );

    socket.on("innings_change", ({ target, newBatter, scores }) => {
      setTarget(target);
      setBatter(newBatter);
      setScores(scores);
      setHasMoved(false);
      setInnings(2);
      setMessage(`Innings break! Target: ${target}`);
    });

    socket.on("game_over", ({ winner }) => {
      setWinner(winner);
      setPhase("GAME_OVER");
    });

    socket.on("opponent_left", () => {
      setMessage("Opponent disconnected.");
      setPhase("GAME_OVER");
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [mode]);

  const myId =
    mode === "COMPUTER" ? LOCAL_PLAYER_ID : socketRef.current?.id ?? sessionId;
  const isBatting = batter === myId;
  const opponentLabel = mode === "COMPUTER" ? "Computer" : "Opponent";
  const myScore = scores[myId] ?? 0;
  const oppId =
    mode === "COMPUTER"
      ? COMPUTER_ID
      : Object.keys(scores).find((id) => id !== myId) ?? "";
  const oppScore = scores[oppId] ?? 0;

  const handleComputerMove = useCallback((num: number) => {
    if (phase !== "PLAYING") return;

    const computerMove = Math.floor(Math.random() * 6) + 1;
    const currentBatter = batter;
    const isUserBatting = currentBatter === LOCAL_PLAYER_ID;
    const batterMove = isUserBatting ? num : computerMove;
    const bowlerMove = isUserBatting ? computerMove : num;

    setLastTurn({ batterMove, bowlerMove });

    if (batterMove === bowlerMove) {
      if (innings === 1) {
        const newTarget = (scores[currentBatter] ?? 0) + 1;
        const newBatter =
          currentBatter === LOCAL_PLAYER_ID ? COMPUTER_ID : LOCAL_PLAYER_ID;

        setTarget(newTarget);
        setBatter(newBatter);
        setInnings(2);
        setMessage(`💥 WICKET! Innings break. Target: ${newTarget}`);
        return;
      }

      setMessage("💥 WICKET! Same number!");
      finishComputerGame(scores);
      return;
    }

    const runsScored = batterMove;
    const nextScores = {
      ...scores,
      [currentBatter]: (scores[currentBatter] ?? 0) + runsScored,
    };

    setScores(nextScores);
    setMessage(
      isUserBatting
        ? `+${runsScored} runs!`
        : `Computer scored ${runsScored} runs!`,
    );

    if (innings === 2 && target !== null) {
      const chasingScore = nextScores[currentBatter] ?? 0;
      if (chasingScore >= target) {
        setWinner(currentBatter);
        setPhase("GAME_OVER");
      }
    }
  }, [batter, finishComputerGame, innings, phase, scores, target]);

  const handleMove = useCallback((num: number) => {
    if (mode === "COMPUTER") {
      handleComputerMove(num);
      return;
    }

    if (!socketRef.current || phase !== "PLAYING" || hasMoved) return;
    socketRef.current.emit("play_move", { move: num });
    setHasMoved(true);
    setMessage("Waiting for opponent...");
  }, [handleComputerMove, hasMoved, mode, phase]);

  useEffect(() => {
    if (phase !== "PLAYING") {
      setCountdown(null);
      return;
    }

    if (mode === "FRIEND" && hasMoved) {
      setCountdown(null);
      return;
    }

    setCountdown(MOVE_TIMEOUT_SECONDS);

    const intervalId = setInterval(() => {
      setCountdown((prev) => {
        if (prev === null) return null;
        return prev > 0 ? prev - 1 : 0;
      });
    }, 1000);

    const timeoutId = setTimeout(() => {
      const autoMove = Math.floor(Math.random() * 6) + 1;
      handleMove(autoMove);
    }, MOVE_TIMEOUT_SECONDS * 1000);

    return () => {
      clearInterval(intervalId);
      clearTimeout(timeoutId);
    };
  }, [batter, handleMove, hasMoved, innings, lastTurn, mode, phase]);

  const handlePlayAgain = () => {
    if (mode === "COMPUTER") {
      startComputerGame();
      return;
    }

    window.location.reload();
  };

  return (
    <div className='min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-4'>
      <div className='max-w-md w-full bg-slate-800 rounded-xl p-6 shadow-2xl text-center'>
        <h1 className='text-3xl font-bold mb-1 text-emerald-400'>
          🏏 Hand Cricket
        </h1>
        <p className='text-sm text-slate-400 mb-6 h-5'>
          {phase === "PLAYING" &&
            (isBatting ? "You are BATTING 🏏" : "You are BOWLING 🎳")}
          {phase === "WAITING" && "Open another tab to play!"}
          {phase === "GAME_OVER" && "Game Over"}
          {phase === "CONNECTING" && "Connecting..."}
          {phase === "MODE_SELECT" && "Pick who you want to play against"}
        </p>

        {phase === "MODE_SELECT" && (
          <div className='space-y-3 mb-4'>
            <button
              onClick={startComputerGame}
              className='w-full py-3 bg-emerald-600 hover:bg-emerald-500 rounded-lg font-bold transition-colors'
            >
              Play vs Computer
            </button>
            <button
              onClick={startFriendGame}
              className='w-full py-3 bg-blue-600 hover:bg-blue-500 rounded-lg font-bold transition-colors'
            >
              Play vs Friend
            </button>
          </div>
        )}

        {phase !== "MODE_SELECT" && (
          <div className='flex justify-between bg-slate-700 p-4 rounded-lg mb-4'>
            <div>
              <p className='text-xs text-slate-400 mb-1'>You</p>
              <p className='text-3xl font-bold text-emerald-400'>{myScore}</p>
            </div>
            <div className='text-slate-500 font-bold self-center text-xl'>
              VS
            </div>
            <div>
              <p className='text-xs text-slate-400 mb-1'>{opponentLabel}</p>
              <p className='text-3xl font-bold text-blue-400'>{oppScore}</p>
            </div>
          </div>
        )}

        {target && innings === 2 && phase !== "GAME_OVER" && (
          <p className='text-amber-400 mb-3 font-semibold'>
            🎯 Target: {target}
          </p>
        )}

        <div className='h-20 flex flex-col justify-center mb-4 bg-slate-700/50 rounded-lg px-4'>
          <p className='text-lg font-semibold'>{message}</p>
          {phase === "PLAYING" && countdown !== null && (
            <p className='text-sm text-amber-400 mt-1'>
              ⏳ Pick a number in {countdown}s
            </p>
          )}
          {lastTurn && phase !== "WAITING" && (
            <p className='text-sm text-slate-400 mt-1'>
              Bat{" "}
              <span className='text-emerald-400 font-bold'>
                {lastTurn.batterMove}
              </span>
              {" vs "}
              Bowl{" "}
              <span className='text-blue-400 font-bold'>
                {lastTurn.bowlerMove}
              </span>
            </p>
          )}
        </div>

        {phase === "PLAYING" && (
          <div className='grid grid-cols-3 gap-3'>
            {[1, 2, 3, 4, 5, 6].map((num) => (
              <button
                key={num}
                onClick={() => handleMove(num)}
                disabled={hasMoved}
                className={`py-4 rounded-lg text-2xl font-bold transition-all
                  ${
                    hasMoved
                      ? "bg-slate-600 text-slate-400 cursor-not-allowed"
                      : "bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white shadow-lg"
                  }`}
              >
                {num}
              </button>
            ))}
          </div>
        )}

        {phase === "GAME_OVER" && (
          <div className='mt-4 bg-slate-700 p-6 rounded-lg'>
            <h2 className='text-2xl font-bold mb-3'>
              {winner === "draw"
                ? "🤝 It's a Draw!"
                : winner === myId
                  ? "🎉 You Win!"
                  : "💀 You Lose!"}
            </h2>
            <button
              onClick={handlePlayAgain}
              className='w-full py-3 bg-emerald-600 hover:bg-emerald-500 rounded-lg font-bold transition-colors'
            >
              Play Again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
