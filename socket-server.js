const { createServer } = require("http");
const { Server } = require("socket.io");
const { initDictionary, isValidWord } = require("./utils/dictionary");
const os = require("os");

function getLocalIpAddress() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return 'localhost';
}
const localIp = getLocalIpAddress();

const PORT = process.env.PORT || 6263;
const server = createServer();
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const rooms = {};

// Initialize dictionary
initDictionary().then(() => {
  console.log("Dictionary system fully loaded.");
});

// Helper to get active player
function getActivePlayer(room) {
  return room.players[room.activePlayerIndex];
}

// Start timer for a room
function startTurnTimer(roomName) {
  const room = rooms[roomName];
  if (!room) return;

  if (room.timerInterval) {
    clearInterval(room.timerInterval);
  }

  room.turnTimeLeft = room.turnDuration;
  
  // Broadcast initial time
  io.to(roomName).emit("timer-tick", {
    timeLeft: room.turnTimeLeft,
    activePlayerIndex: room.activePlayerIndex
  });

  room.timerInterval = setInterval(() => {
    if (!rooms[roomName] || rooms[roomName].gameState !== "playing") {
      clearInterval(room.timerInterval);
      return;
    }

    // Skip timer tick if game is paused
    if (rooms[roomName].isPaused) {
      return;
    }

    rooms[roomName].turnTimeLeft--;

    io.to(roomName).emit("timer-tick", {
      timeLeft: rooms[roomName].turnTimeLeft,
      activePlayerIndex: rooms[roomName].activePlayerIndex
    });

    if (rooms[roomName].turnTimeLeft <= 0) {
      handleTurnTimeout(roomName);
    }
  }, 1000);
}

// Handle when turn timer reaches 0
function handleTurnTimeout(roomName) {
  const room = rooms[roomName];
  if (!room) return;

  const currentPlayer = getActivePlayer(room);
  currentPlayer.turnsPlayed++;

  // Advance turn
  room.activePlayerIndex = (room.activePlayerIndex + 1) % room.players.length;
  
  // If we looped back to first player, advance round
  if (room.activePlayerIndex === 0) {
    room.currentRound++;
  }

  // Broadcast skip notice
  io.to(roomName).emit("toast-message", {
    type: "info",
    text: `Time's up! ${currentPlayer.name}'s turn was skipped.`
  });

  // Check if game is over
  if (room.rounds !== -1 && room.currentRound > room.rounds) {
    endGame(roomName);
  } else {
    startTurnTimer(roomName);
    io.to(roomName).emit("state-update", getCleanRoomState(room));
  }
}

// End the game
function endGame(roomName) {
  const room = rooms[roomName];
  if (!room) return;

  if (room.timerInterval) {
    clearInterval(room.timerInterval);
    room.timerInterval = null;
  }

  room.gameState = "ended";
  
  // Sort scoreboard for final screen
  const sortedScoreboard = [...room.players].sort((a, b) => b.score - a.score);
  const winner = sortedScoreboard[0];

  io.to(roomName).emit("state-update", getCleanRoomState(room));
  io.to(roomName).emit("game-over", {
    winner,
    scoreboard: sortedScoreboard
  });
}

// Clean room state to avoid circular references and socket leaks
function getCleanRoomState(room) {
  return {
    roomName: room.roomName,
    serverIp: localIp,
    isPaused: room.isPaused,
    players: room.players.map(p => ({
      id: p.id,
      name: p.name,
      score: p.score,
      turnsPlayed: p.turnsPlayed,
      turnsCorrect: p.turnsCorrect,
      joined: p.joined,
      isHost: p.isHost
    })),
    maxPlayers: room.maxPlayers,
    rounds: room.rounds,
    currentRound: room.currentRound,
    turnDuration: room.turnDuration,
    wordHistory: room.wordHistory,
    activePlayerIndex: room.activePlayerIndex,
    turnTimeLeft: room.turnTimeLeft,
    gameState: room.gameState
  };
}

io.on("connection", (socket) => {
  console.log(`Socket connected: ${socket.id}`);

  // 1. Create Room (Host setup)
  socket.on("create-room", ({ roomName, playerNames, turnDuration, rounds }) => {
    const cleanedRoomName = roomName.trim();
    
    if (!cleanedRoomName) {
      socket.emit("error-message", "Room name is required.");
      return;
    }

    if (rooms[cleanedRoomName]) {
      // Room already exists, but we can allow re-creation or joining if finished
      if (rooms[cleanedRoomName].timerInterval) {
        clearInterval(rooms[cleanedRoomName].timerInterval);
      }
    }

    const players = playerNames.map((name, index) => ({
      id: index === 0 ? socket.id : null, // Host takes Player 1 slot
      name: name.trim(),
      score: 0,
      turnsPlayed: 0,
      turnsCorrect: 0,
      joined: index === 0,
      isHost: index === 0
    }));

    rooms[cleanedRoomName] = {
      roomName: cleanedRoomName,
      players,
      maxPlayers: players.length,
      rounds: rounds || 5,
      currentRound: 1,
      turnDuration: turnDuration || 60,
      wordHistory: [],
      usedWords: new Set(),
      activePlayerIndex: 0,
      turnTimeLeft: turnDuration || 60,
      gameState: "waiting",
      hostSocketId: socket.id,
      isPaused: false,
      timerInterval: null
    };

    socket.join(cleanedRoomName);
    
    console.log(`Room created: ${cleanedRoomName} with ${players.length} players. Host: ${players[0].name}`);
    
    io.to(cleanedRoomName).emit("state-update", getCleanRoomState(rooms[cleanedRoomName]));
  });

  // 1b. Start Game (Transition from Lobby to Play)
  socket.on("start-game", ({ roomName }) => {
    const room = rooms[roomName];
    if (!room) return;

    if (socket.id !== room.hostSocketId) {
      socket.emit("error-message", "Only the host can start the match.");
      return;
    }

    room.gameState = "playing";
    startTurnTimer(roomName);
    
    io.to(roomName).emit("toast-message", {
      type: "success",
      text: "The match has started!"
    });
    io.to(roomName).emit("state-update", getCleanRoomState(room));
  });

  // 2. Join Room (Other players or host re-joining)
  socket.on("join-room", ({ roomName, playerName }) => {
    const cleanedRoomName = roomName.trim();
    const room = rooms[cleanedRoomName];

    if (!room) {
      socket.emit("error-message", "Room not found.");
      return;
    }

    // Connect to room roomName
    socket.join(cleanedRoomName);

    // If playerName is provided, try to claim that slot
    if (playerName) {
      const player = room.players.find(p => p.name.toLowerCase() === playerName.toLowerCase().trim());
      
      if (player) {
        // Claim the slot
        player.id = socket.id;
        player.joined = true;
        
        io.to(cleanedRoomName).emit("toast-message", {
          type: "success",
          text: `${player.name} joined the game!`
        });
      }
    }

    socket.emit("state-update", getCleanRoomState(room));
    // Also notify other room members
    socket.to(cleanedRoomName).emit("state-update", getCleanRoomState(room));
  });

  // 3. Word Submission
  socket.on("submit-word", async ({ roomName, word }) => {
    const room = rooms[roomName];
    if (!room) {
      socket.emit("error-message", "Room not found.");
      return;
    }

    if (room.gameState !== "playing") {
      socket.emit("error-message", "Game is not currently active.");
      return;
    }

    if (room.isPaused) {
      socket.emit("error-message", "The game is currently paused.");
      return;
    }

    const currentPlayer = getActivePlayer(room);
    
    // Get count of connected sockets in the room to determine mode (Pass-and-Play vs Strict Multi-device)
    const clients = io.sockets.adapter.rooms.get(roomName);
    const numConnected = clients ? clients.size : 0;

    // Authorization Check:
    const isCurrentPlayerSocket = socket.id === currentPlayer.id;
    
    // Only allow Host proxying if in single-device mode (only 1 player socket connected)
    const isHostProxy = (numConnected <= 1 && currentPlayer.id === null && socket.id === room.hostSocketId);

    if (!isCurrentPlayerSocket && !isHostProxy) {
      socket.emit("error-message", "It is not your turn!");
      return;
    }

    const cleanedWord = word.trim().toLowerCase();

    // 1. Length validation (Min 3)
    if (cleanedWord.length < 3) {
      socket.emit("error-message", "Word must be at least 3 letters long.");
      return;
    }

    // 2. Letter chain validation (Matches last letter of previous word)
    if (room.wordHistory.length > 0) {
      const prevWord = room.wordHistory[0].word.toLowerCase();
      const requiredLetter = prevWord.charAt(prevWord.length - 1);
      
      if (cleanedWord.charAt(0) !== requiredLetter) {
        socket.emit("error-message", `Word must start with the letter "${requiredLetter.toUpperCase()}".`);
        return;
      }
    }

    // 3. Duplicate check
    if (room.usedWords.has(cleanedWord)) {
      socket.emit("duplicate-word-error", {
        word: cleanedWord,
        message: "This word has already been used."
      });
      return;
    }

    // 4. Dictionary validation
    const isValid = await isValidWord(cleanedWord);
    if (!isValid) {
      socket.emit("error-message", `"${word}" is not a valid English word.`);
      return;
    }

    // If all validation passes, calculate score based on word length and speed
    const basePoints = cleanedWord.length * 2;
    const speedBonus = room.turnTimeLeft; // Higher is faster
    const points = basePoints + speedBonus;
    
    currentPlayer.score += points;
    currentPlayer.turnsPlayed++;
    currentPlayer.turnsCorrect++;

    // Add to history (newest first)
    room.wordHistory.unshift({
      word: word.trim(), // Keep original casing for display
      player: currentPlayer.name,
      points,
      timestamp: Date.now()
    });
    
    room.usedWords.add(cleanedWord);

    // Advance turn
    room.activePlayerIndex = (room.activePlayerIndex + 1) % room.players.length;
    
    // If we looped back to first player, advance round
    if (room.activePlayerIndex === 0) {
      room.currentRound++;
    }

    // Check if game is completed
    if (room.rounds !== -1 && room.currentRound > room.rounds) {
      endGame(roomName);
    } else {
      startTurnTimer(roomName);
      
      io.to(roomName).emit("word-accepted", {
        word: word.trim(),
        player: currentPlayer.name,
        points
      });
      
      io.to(roomName).emit("state-update", getCleanRoomState(room));
    }
  });

  // 3b. End Game manually (Host control in Unlimited mode)
  socket.on("end-game", ({ roomName }) => {
    const room = rooms[roomName];
    if (!room) return;
    const hostPlayer = room.players.find(p => p.isHost);
    const isHost = (socket.id === room.hostSocketId) || (hostPlayer && hostPlayer.id === socket.id);
    if (isHost) {
      endGame(roomName);
    }
  });

  // 3c. Toggle Pause (Host control)
  socket.on("toggle-pause", ({ roomName }) => {
    const room = rooms[roomName];
    if (!room) return;
    const hostPlayer = room.players.find(p => p.isHost);
    const isHost = (socket.id === room.hostSocketId) || (hostPlayer && hostPlayer.id === socket.id);
    if (isHost) {
      room.isPaused = !room.isPaused;
      
      io.to(roomName).emit("toast-message", {
        type: "info",
        text: room.isPaused ? "Game paused by Host." : "Game resumed by Host."
      });
      io.to(roomName).emit("state-update", getCleanRoomState(room));
    }
  });

  // 3d. Kick Player (Host control)
  socket.on("kick-player", ({ roomName, playerNameToKick }) => {
    const room = rooms[roomName];
    if (!room) return;

    const hostPlayer = room.players.find(p => p.isHost);
    const isHost = (socket.id === room.hostSocketId) || (hostPlayer && hostPlayer.id === socket.id);
    if (!isHost) {
      socket.emit("error-message", "Only the host can kick players.");
      return;
    }

    const kickIdx = room.players.findIndex(p => p.name.toLowerCase() === playerNameToKick.toLowerCase().trim());
    if (kickIdx === -1) return;

    const kickedPlayer = room.players[kickIdx];
    
    if (kickedPlayer.id) {
      const kickedSocket = io.sockets.sockets.get(kickedPlayer.id);
      if (kickedSocket) {
        kickedSocket.leave(roomName);
        kickedSocket.emit("toast-message", { type: "warning", text: "You have been kicked from the room." });
        kickedSocket.emit("return-to-home");
      }
    }

    room.players.splice(kickIdx, 1);
    room.maxPlayers = room.players.length;

    // Adjust activePlayerIndex
    if (room.players.length > 0) {
      if (room.activePlayerIndex === kickIdx) {
        room.activePlayerIndex = room.activePlayerIndex % room.players.length;
        if (room.gameState === "playing") {
          startTurnTimer(roomName);
        }
      } else if (room.activePlayerIndex > kickIdx) {
        room.activePlayerIndex--;
      }
    }

    io.to(roomName).emit("toast-message", {
      type: "warning",
      text: `${kickedPlayer.name} has been kicked from the game.`
    });

    if (room.players.length < 2 && room.gameState === "playing") {
      io.to(roomName).emit("toast-message", {
        type: "info",
        text: "Not enough players. Match ended."
      });
      endGame(roomName);
    } else {
      io.to(roomName).emit("state-update", getCleanRoomState(room));
    }
  });

  // 4. Play Again (Restart with same settings)
  socket.on("restart-game", ({ roomName }) => {
    const room = rooms[roomName];
    if (!room) return;

    const hostPlayer = room.players.find(p => p.isHost);
    const isHost = (socket.id === room.hostSocketId) || (hostPlayer && hostPlayer.id === socket.id);
    if (!isHost) {
      socket.emit("error-message", "Only the host can restart the game.");
      return;
    }

    room.currentRound = 1;
    room.wordHistory = [];
    room.usedWords.clear();
    room.activePlayerIndex = 0;
    room.gameState = "playing";
    
    // Reset player scores
    room.players.forEach(p => {
      p.score = 0;
      p.turnsPlayed = 0;
      p.turnsCorrect = 0;
    });

    startTurnTimer(roomName);
    io.to(roomName).emit("state-update", getCleanRoomState(room));
    io.to(roomName).emit("game-restarted");
  });

  // 5. New Game (Clear room, return players to home)
  socket.on("new-game", ({ roomName }) => {
    const room = rooms[roomName];
    if (!room) return;

    const hostPlayer = room.players.find(p => p.isHost);
    const isHost = (socket.id === room.hostSocketId) || (hostPlayer && hostPlayer.id === socket.id);
    if (!isHost) {
      socket.emit("error-message", "Only the host can start a new game lobby.");
      return;
    }

    if (room.timerInterval) {
      clearInterval(room.timerInterval);
    }
    delete rooms[roomName];
    io.to(roomName).emit("return-to-home");
  });

  // 6. Handle Disconnection
  socket.on("disconnect", () => {
    console.log(`Socket disconnected: ${socket.id}`);
    
    // Find room and mark player as offline
    Object.keys(rooms).forEach(roomName => {
      const room = rooms[roomName];
      const player = room.players.find(p => p.id === socket.id);
      if (player) {
        player.joined = false;
        player.id = null; // Free up the slot
        
        io.to(roomName).emit("state-update", getCleanRoomState(room));
        io.to(roomName).emit("toast-message", {
          type: "info",
          text: `${player.name} went offline.`
        });
      }
    });
  });
});

server.listen(PORT, () => {
  console.log(`Socket.io server running on port ${PORT}`);
});
