"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { io, Socket } from "socket.io-client";

export interface Player {
  id: string | null;
  name: string;
  score: number;
  turnsPlayed: number;
  turnsCorrect: number;
  joined: boolean;
  isHost: boolean;
}

export interface WordHistoryEntry {
  word: string;
  player: string;
  points: number;
  timestamp: number;
}

export interface RoomState {
  roomName: string;
  serverIp?: string;
  isPaused?: boolean;
  players: Player[];
  maxPlayers: number;
  rounds: number;
  currentRound: number;
  turnDuration: number;
  wordHistory: WordHistoryEntry[];
  activePlayerIndex: number;
  turnTimeLeft: number;
  gameState: "waiting" | "playing" | "ended";
}

export interface ToastMessage {
  id: string;
  type: "success" | "error" | "info" | "warning";
  text: string;
  duration?: number;
}

export function useSocket() {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [timer, setTimer] = useState(60);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [duplicateWordError, setDuplicateWordError] = useState<{ word: string; message: string } | null>(null);

  const localTimerInterval = useRef<NodeJS.Timeout | null>(null);

  // Helper to add toast notifications
  const addToast = useCallback((text: string, type: ToastMessage["type"] = "info", duration = 3000) => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, type, text, duration }]);
    
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, duration);
  }, []);

  // Connect socket
  const initSocket = useCallback(() => {
    if (socket) return socket;

    const socketUrl = window.location.origin;

    console.log(`Connecting to WebSocket server at: ${socketUrl}`);
    const newSocket = io(socketUrl, {
      autoConnect: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
    });

    newSocket.on("connect", () => {
      console.log("WebSocket connected!");
      setIsConnected(true);
    });

    newSocket.on("disconnect", () => {
      console.log("WebSocket disconnected!");
      setIsConnected(false);
    });

    newSocket.on("state-update", (state: RoomState) => {
      console.log("State updated:", state);
      setRoomState(state);
      setTimer(state.turnTimeLeft);
      setDuplicateWordError(null); // Clear errors on state update
    });

    newSocket.on("timer-tick", ({ timeLeft }: { timeLeft: number }) => {
      setTimer(timeLeft);
    });

    newSocket.on("toast-message", ({ text, type }: { text: string; type: ToastMessage["type"] }) => {
      addToast(text, type);
    });

    newSocket.on("error-message", (message: string) => {
      addToast(message, "error");
    });

    newSocket.on("duplicate-word-error", ({ word, message }: { word: string; message: string }) => {
      setDuplicateWordError({ word, message });
      addToast(message, "error", 4000);
    });

    newSocket.on("word-accepted", ({ word, player, points }: { word: string; player: string; points: number }) => {
      addToast(`"${word}" accepted! +${points} points for ${player}`, "success", 2000);
    });

    newSocket.on("game-restarted", () => {
      addToast("Game restarted!", "success");
    });

    newSocket.on("return-to-home", () => {
      setRoomState(null);
      setDuplicateWordError(null);
    });

    setSocket(newSocket);
    return newSocket;
  }, [socket, addToast]);

  // Clean up socket connections and timers
  useEffect(() => {
    return () => {
      if (socket) {
        socket.disconnect();
      }
      if (localTimerInterval.current) {
        clearInterval(localTimerInterval.current);
      }
    };
  }, [socket]);

  // Handle client-side smooth countdown interpolation (reduces stuttering between network updates)
  useEffect(() => {
    if (localTimerInterval.current) {
      clearInterval(localTimerInterval.current);
    }

    if (roomState && roomState.gameState === "playing" && !roomState.isPaused) {
      localTimerInterval.current = setInterval(() => {
        setTimer((prev) => (prev > 0 ? prev - 1 : 0));
      }, 1000);
    }

    return () => {
      if (localTimerInterval.current) {
        clearInterval(localTimerInterval.current);
      }
    };
  }, [roomState]);

  // Socket Actions
  const createRoom = useCallback((roomName: string, playerNames: string[], turnDuration: number, rounds: number) => {
    const s = initSocket();
    s.emit("create-room", { roomName, playerNames, turnDuration, rounds });
  }, [initSocket]);

  const joinRoom = useCallback((roomName: string, playerName?: string) => {
    const s = initSocket();
    s.emit("join-room", { roomName, playerName });
  }, [initSocket]);

  const submitWord = useCallback((roomName: string, word: string) => {
    if (socket) {
      socket.emit("submit-word", { roomName, word });
    }
  }, [socket]);

  const restartGame = useCallback((roomName: string) => {
    if (socket) {
      socket.emit("restart-game", { roomName });
    }
  }, [socket]);

  const newGame = useCallback((roomName: string) => {
    if (socket) {
      socket.emit("new-game", { roomName });
    }
  }, [socket]);

  const startGame = useCallback((roomName: string) => {
    if (socket) {
      socket.emit("start-game", { roomName });
    }
  }, [socket]);

  const endMatch = useCallback((roomName: string) => {
    if (socket) {
      socket.emit("end-game", { roomName });
    }
  }, [socket]);

  const togglePause = useCallback((roomName: string) => {
    if (socket) {
      socket.emit("toggle-pause", { roomName });
    }
  }, [socket]);

  const kickPlayer = useCallback((roomName: string, playerName: string) => {
    if (socket) {
      socket.emit("kick-player", { roomName, playerNameToKick: playerName });
    }
  }, [socket]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return {
    socket,
    isConnected,
    roomState,
    timer,
    toasts,
    duplicateWordError,
    createRoom,
    joinRoom,
    submitWord,
    restartGame,
    newGame,
    startGame,
    endMatch,
    togglePause,
    kickPlayer,
    addToast,
    removeToast,
    setDuplicateWordError
  };
}
