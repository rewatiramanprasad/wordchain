"use client";

import React, { useState, useEffect, useRef } from "react";
import { useSocket, Player, WordHistoryEntry } from "../hooks/useSocket";
import { motion, AnimatePresence } from "framer-motion";
import confetti from "canvas-confetti";
import { 
  Users, 
  Timer, 
  RotateCcw, 
  Sparkles, 
  Plus, 
  Play, 
  Pause,
  ArrowRight, 
  Trophy, 
  Volume2, 
  VolumeX, 
  Home, 
  Send, 
  CheckCircle, 
  AlertCircle, 
  User, 
  UserMinus,
  HelpCircle,
  Hash,
  Crown
} from "lucide-react";

// Web Audio API Synthesizer for high-fidelity game sounds (works completely offline)
class SoundEffects {
  ctx: AudioContext | null = null;
  enabled = true;

  init() {
    if (!this.ctx && typeof window !== "undefined") {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
  }

  playSuccess() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    
    osc.type = "sine";
    osc.frequency.setValueAtTime(523.25, now); // C5
    osc.frequency.setValueAtTime(659.25, now + 0.08); // E5
    osc.frequency.setValueAtTime(783.99, now + 0.16); // G5
    
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.35);
  }

  playError() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    
    osc.type = "triangle";
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.linearRampToValueAtTime(100, now + 0.25);
    
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playTick() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    
    osc.type = "sine";
    osc.frequency.setValueAtTime(1000, now);
    
    gain.gain.setValueAtTime(0.02, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  playBounce() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    
    osc.type = "sine";
    osc.frequency.setValueAtTime(300, now);
    osc.frequency.exponentialRampToValueAtTime(600, now + 0.1);
    osc.frequency.exponentialRampToValueAtTime(450, now + 0.22);
    
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  playGameOver() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    
    osc.type = "sine";
    osc.frequency.setValueAtTime(523.25, now); // C5
    osc.frequency.setValueAtTime(659.25, now + 0.1); // E5
    osc.frequency.setValueAtTime(783.99, now + 0.2); // G5
    osc.frequency.setValueAtTime(1046.50, now + 0.3); // C6
    
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.6);
  }
}

const sounds = new SoundEffects();

export default function HomeGame() {
  const {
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
    removeToast
  } = useSocket();

  // Navigation / View states
  // 'home' | 'create-setup' | 'join-setup' | 'gameplay'
  const [currentView, setCurrentView] = useState<"home" | "create-setup" | "join-setup">("home");
  
  // Create Room state
  const [setupRoomName, setSetupRoomName] = useState("");
  const [playerCount, setPlayerCount] = useState(6);
  const [playerNames, setPlayerNames] = useState<string[]>(["Raman", "Sanskar", "Riya", "Aanchal", "Varun", "Adarsh", "", "", "", ""]);
  const [turnDuration, setTurnDuration] = useState(60);
  const [rounds, setRounds] = useState(5);
  
  // Join Room state
  const [joinRoomNameInput, setJoinRoomNameInput] = useState("");
  const [isJoinNameSelection, setIsJoinNameSelection] = useState(false);
  
  // Player context
  const [localPlayerName, setLocalPlayerName] = useState("");
  
  // Input word state
  const [inputWord, setInputWord] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  
  // Sound enabled state
  const [soundEnabled, setSoundEnabled] = useState(true);

  // Submission lock state to prevent fast double submits
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Reset lock when turn progresses
  useEffect(() => {
    setIsSubmitting(false);
  }, [roomState?.activePlayerIndex, roomState?.wordHistory.length]);

  // Reset lock if an error occurs so the player can re-submit
  useEffect(() => {
    if (toasts.length > 0) {
      const latest = toasts[toasts.length - 1];
      if (latest.type === "error") {
        setIsSubmitting(false);
      }
    }
  }, [toasts]);

  // Invite link copying helper states
  const [copiedLink, setCopiedLink] = useState(false);

  const getInviteLink = () => {
    if (typeof window === "undefined") return "";
    const protocol = window.location.protocol;
    const roomName = roomState ? roomState.roomName : setupRoomName;
    
    let host = window.location.host;
    // Replace localhost or 127.0.0.1 with the detected server-side network IP
    if (roomState?.serverIp && roomState.serverIp !== "localhost" && roomState.serverIp !== "127.0.0.1" && roomState.serverIp !== "0.0.0.0") {
      host = `${roomState.serverIp}:6262`;
    }
    
    return `${protocol}//${host}/?room=${encodeURIComponent(roomName)}`;
  };

  const fallbackCopyText = (text: string) => {
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.style.position = "fixed";
    textArea.style.top = "0";
    textArea.style.left = "0";
    textArea.style.opacity = "0";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    
    try {
      const successful = document.execCommand("copy");
      if (successful) {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
      } else {
        alert("Could not copy link automatically. Please select it manually.");
      }
    } catch (err) {
      console.error("Fallback copy failed:", err);
      alert("Could not copy link automatically. Please select it manually.");
    }
    
    document.body.removeChild(textArea);
  };

  const handleCopyLink = () => {
    const link = getInviteLink();
    if (!link) return;
    
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link)
        .then(() => {
          setCopiedLink(true);
          setTimeout(() => setCopiedLink(false), 2000);
        })
        .catch((err) => {
          console.warn("Clipboard API failed, using fallback:", err);
          fallbackCopyText(link);
        });
    } else {
      fallbackCopyText(link);
    }
  };

  // Check URL query parameters for auto-joining on mount
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const roomParam = params.get("room") || params.get("join");
      if (roomParam) {
        setCurrentView("join-setup");
        setJoinRoomNameInput(roomParam);
        joinRoom(roomParam);
        setIsJoinNameSelection(true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Trigger confetti and play winner sound on game end
  useEffect(() => {
    if (roomState?.gameState === "ended") {
      sounds.playGameOver();
      confetti({
        particleCount: 150,
        spread: 80,
        origin: { y: 0.6 }
      });
    }
  }, [roomState?.gameState]);

  // Play ticks and audio feedback
  useEffect(() => {
    if (roomState?.gameState === "playing" && timer <= 5 && timer > 0) {
      sounds.playTick();
    }
  }, [timer, roomState?.gameState]);

  // Connect local settings for audio
  useEffect(() => {
    sounds.enabled = soundEnabled;
  }, [soundEnabled]);

  // Synchronize view with Room State
  useEffect(() => {
    if (roomState) {
      // Auto transition to gameplay if room is active
      // (This will trigger when host creates or player joins)
      if (currentView !== "home") {
        // Keep view in sync
      }
    } else {
      if (currentView === "home" && localPlayerName) {
        setLocalPlayerName("");
      }
    }
  }, [roomState, currentView]);

  // Auto-focus input when it becomes local player's turn
  const isActivePlayer = !!(roomState && roomState.gameState === "playing" &&
    roomState.players[roomState.activePlayerIndex]?.name?.toLowerCase() === localPlayerName?.toLowerCase());
  
  const isHost = !!(roomState && localPlayerName?.toLowerCase() === roomState.players[0]?.name?.toLowerCase());
  const unclaimedSlot = roomState && roomState.players[roomState.activePlayerIndex]?.id === null;
  const isMyTurn = !!(isActivePlayer || (isHost && unclaimedSlot));

  useEffect(() => {
    if (isMyTurn && inputRef.current) {
      // Small timeout to guarantee DOM is updated
      setTimeout(() => {
        inputRef.current?.focus();
      }, 100);
    }
  }, [isMyTurn, roomState?.activePlayerIndex]);

  // Alert player with a bounce sound when their turn starts
  const wasMyTurnRef = useRef(false);
  useEffect(() => {
    if (roomState && roomState.gameState === "playing" && isMyTurn) {
      if (!wasMyTurnRef.current) {
        sounds.playBounce();
      }
    }
    wasMyTurnRef.current = isMyTurn;
  }, [isMyTurn, roomState?.gameState]);

  // Sound triggers on new events
  useEffect(() => {
    if (toasts.length > 0) {
      const latest = toasts[toasts.length - 1];
      if (latest.type === "success") {
        sounds.playSuccess();
      } else if (latest.type === "error") {
        sounds.playError();
      }
    }
  }, [toasts]);

  // Setup form player fields generation
  const handlePlayerCountChange = (val: number) => {
    setPlayerCount(val);
    // Pad array with default names if they are empty
    const defaults = ["Raman", "Sanskar", "Riya", "Aanchal", "Varun", "Adarsh", "Sneha", "Kabir", "Neha", "Rohit"];
    const updated = [...playerNames];
    for (let i = 0; i < val; i++) {
      if (!updated[i] || updated[i].trim() === "") {
        updated[i] = defaults[i];
      }
    }
    setPlayerNames(updated);
  };

  // Submit action for word
  const handleWordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomState || !inputWord.trim() || isSubmitting) return;
    
    setIsSubmitting(true);
    submitWord(roomState.roomName, inputWord.trim());
    setInputWord("");
  };

  // Create room button click
  const handleCreateRoomSubmit = () => {
    if (!setupRoomName.trim()) {
      sounds.playError();
      alert("Please enter a room name.");
      return;
    }
    
    // Filter out names based on selected player count
    const activeNames = playerNames.slice(0, playerCount).map((n, i) => n.trim() || `Player ${i + 1}`);
    
    // Creator is Player 1
    const hostName = activeNames[0];
    setLocalPlayerName(hostName);
    
    createRoom(setupRoomName, activeNames, turnDuration, rounds);
  };

  // Join room submit (Search room name)
  const handleJoinSearchSubmit = () => {
    if (!joinRoomNameInput.trim()) {
      sounds.playError();
      alert("Please enter a room name.");
      return;
    }
    
    // Trigger join room to query room state
    joinRoom(joinRoomNameInput);
    setIsJoinNameSelection(true);
  };

  // Select slot in Join flow
  const handleSelectSlot = (playerName: string) => {
    setLocalPlayerName(playerName);
    joinRoom(joinRoomNameInput, playerName);
  };

  // Reset helper
  const handleExitRoom = () => {
    newGame(roomState?.roomName || "");
    setCurrentView("home");
    setLocalPlayerName("");
    setIsJoinNameSelection(false);
  };

  const handleGuestLeave = () => {
    if (socket) {
      socket.disconnect();
    }
    setCurrentView("home");
    setLocalPlayerName("");
    setIsJoinNameSelection(false);
  };

  // Calculations for current turn
  const previousWordEntry = roomState?.wordHistory[0];
  const requiredLetter = previousWordEntry 
    ? previousWordEntry.word.charAt(previousWordEntry.word.length - 1).toUpperCase() 
    : "";

  return (
    <div className="relative min-h-screen flex flex-col items-center justify-center p-4 md:p-8">
      {/* Decorative Radial Background */}
      <div className="radial-bg" />
      
      {/* Animated Floating Ambient Letters */}
      <div className="decor-letter top-10 left-10">W</div>
      <div className="decor-letter top-20 right-20">C</div>
      <div className="decor-letter bottom-20 left-20">N</div>
      <div className="decor-letter bottom-10 right-10">P</div>
      <div className="decor-letter top-1/2 left-1/4 opacity-5">G</div>
      <div className="decor-letter top-1/3 right-1/3 opacity-5">R</div>

      {/* Floating Toast Notification Center */}
      <div className="fixed top-5 right-5 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -20, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className={`p-4 rounded-xl shadow-lg border flex items-center gap-3 backdrop-blur-md pointer-events-auto ${
                toast.type === "success" 
                  ? "bg-emerald-950/80 border-emerald-500/30 text-emerald-300"
                  : toast.type === "error"
                  ? "bg-red-950/80 border-red-500/30 text-red-300"
                  : "bg-zinc-900/95 border-zinc-700/50 text-zinc-300"
              }`}
            >
              {toast.type === "success" && <CheckCircle className="w-5 h-5 flex-shrink-0 text-emerald-400" />}
              {toast.type === "error" && <AlertCircle className="w-5 h-5 flex-shrink-0 text-red-400" />}
              <span className="text-sm font-medium">{toast.text}</span>
              <button 
                onClick={() => removeToast(toast.id)} 
                className="ml-auto text-zinc-500 hover:text-zinc-300 text-xs"
              >
                ✕
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Header (Visible on Game Board / Setup) */}
      {roomState && localPlayerName && (
        <header className="w-full max-w-7xl mx-auto flex items-center justify-between pb-6 border-b border-zinc-800/60 mb-6 z-10">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-violet-600 to-indigo-600 flex items-center justify-center font-bold text-white glow-border">W</div>
            <span className="font-bold text-lg tracking-tight">Word Chain</span>
          </div>
          
          <div className="flex items-center gap-2 md:gap-4">
            <span className="hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-zinc-900 border border-zinc-800">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              {roomState.roomName}
            </span>
            {roomState.gameState !== "waiting" && (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-violet-950/40 text-violet-300 border border-violet-800/30">
                Round {roomState.currentRound} / {roomState.rounds}
              </span>
            )}
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-zinc-900 border border-zinc-800">
              <Users className="w-3.5 h-3.5" />
              {roomState.players.length} Players
            </span>
            
            <button
              onClick={() => setSoundEnabled(!soundEnabled)}
              className="p-2 rounded-lg bg-zinc-900 border border-zinc-800/80 hover:bg-zinc-800 transition"
              title={soundEnabled ? "Mute Sound" : "Enable Sound"}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4 text-zinc-300" /> : <VolumeX className="w-4 h-4 text-zinc-500" />}
            </button>

            <button
              onClick={handleCopyLink}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                copiedLink
                  ? "bg-emerald-950/20 text-emerald-400 border-emerald-900/30"
                  : "bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800 hover:text-white"
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              {copiedLink ? "Copied!" : "Copy Link"}
            </button>
            
            <button
              onClick={handleExitRoom}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-950/20 text-red-400 border border-red-900/30 hover:bg-red-900/20 transition text-xs font-semibold"
            >
              <Home className="w-3.5 h-3.5" />
              Exit Room
            </button>
          </div>
        </header>
      )}

      {/* Main Container - Centered Views */}
      <main className="w-full max-w-7xl mx-auto flex flex-col items-center justify-center flex-grow z-10">
        
        {/* VIEW 1: HOME PAGE */}
        {currentView === "home" && !roomState && (
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex flex-col items-center text-center max-w-2xl"
          >
            {/* Glowing Logo Badge */}
            <div className="relative mb-6">
              <div className="absolute inset-0 bg-violet-600/30 rounded-full blur-2xl pulse-glow"></div>
              <div className="w-20 h-20 rounded-2xl bg-gradient-to-tr from-violet-600 to-indigo-600 flex items-center justify-center shadow-lg border border-violet-500/20 relative z-10">
                <span className="text-3xl font-extrabold text-white">W</span>
              </div>
            </div>

            {/* Main Title & Subtitle */}
            <h1 className="text-5xl md:text-7xl font-extrabold tracking-tight mb-4 select-none">
              Word <span className="text-gradient">Chain</span>
            </h1>
            <p className="text-zinc-400 text-lg md:text-xl font-medium mb-10 max-w-md">
              Think Fast. Type Faster. The real-time word connecting game.
            </p>

            {/* Action Buttons Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full max-w-lg mb-12">
              <button
                onClick={() => setCurrentView("create-setup")}
                className="glass-card glass-card-hover p-6 rounded-2xl text-left flex flex-col items-start transition cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-violet-600/20 text-violet-400 flex items-center justify-center mb-4 border border-violet-500/10">
                  <Plus className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-bold text-white mb-1">Create Room</h3>
                <p className="text-zinc-400 text-sm">Host a new game session and invite players.</p>
              </button>

              <button
                onClick={() => setCurrentView("join-setup")}
                className="glass-card glass-card-hover p-6 rounded-2xl text-left flex flex-col items-start transition cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-indigo-600/20 text-indigo-400 flex items-center justify-center mb-4 border border-indigo-500/10">
                  <ArrowRight className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-bold text-white mb-1">Join Room</h3>
                <p className="text-zinc-400 text-sm">Connect to a live room on the local network.</p>
              </button>
            </div>

            {/* Bullet features */}
            <div className="flex flex-wrap items-center justify-center gap-3 mb-12 text-xs font-semibold text-zinc-500 uppercase tracking-widest">
              <span className="px-3 py-1 rounded-full border border-zinc-800/60 bg-zinc-900/30">⚡ Real-time Multiplayer</span>
              <span className="px-3 py-1 rounded-full border border-zinc-800/60 bg-zinc-900/30">👥 2–10 Players</span>
              <span className="px-3 py-1 rounded-full border border-zinc-800/60 bg-zinc-900/30">🏆 Live Leaderboard</span>
              <span className="px-3 py-1 rounded-full border border-zinc-800/60 bg-zinc-900/30">✓ Dictionary Validated</span>
              <span className="px-3 py-1 rounded-full border border-zinc-800/60 bg-zinc-900/30">🔑 No Login Required</span>
            </div>

            {/* Cool stats footer */}
            <div className="w-full max-w-xl border-t border-zinc-800/40 pt-8 grid grid-cols-4 gap-4">
              <div>
                <p className="text-2xl font-bold text-violet-400 glow-text-purple">124K</p>
                <p className="text-[10px] uppercase text-zinc-500 font-bold tracking-wider">Players</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-zinc-200">38K</p>
                <p className="text-[10px] uppercase text-zinc-500 font-bold tracking-wider">Games Played</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-zinc-200">2.1M</p>
                <p className="text-[10px] uppercase text-zinc-500 font-bold tracking-wider">Words Typed</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-emerald-400">99.9%</p>
                <p className="text-[10px] uppercase text-zinc-500 font-bold tracking-wider">Uptime</p>
              </div>
            </div>
          </motion.div>
        )}

        {/* VIEW 2: SETUP ROOM (CREATE) */}
        {currentView === "create-setup" && !roomState && (
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full max-w-xl"
          >
            {/* Steps Progress Indicator (Matches Image 1 layout) */}
            <div className="flex items-center justify-between mb-8 px-4">
              <div className="flex flex-col items-center gap-1.5">
                <span className="w-7 h-7 rounded-full bg-violet-600 text-white font-bold text-xs flex items-center justify-center border-4 border-violet-950">✓</span>
                <span className="text-[10px] text-violet-400 font-bold uppercase tracking-wider">Room Setup</span>
              </div>
              <div className="flex-grow h-0.5 bg-violet-600/30 mx-2 mb-4"></div>
              <div className="flex flex-col items-center gap-1.5">
                <span className="w-7 h-7 rounded-full bg-violet-600 text-white font-bold text-xs flex items-center justify-center">2</span>
                <span className="text-[10px] text-violet-400 font-bold uppercase tracking-wider">Add Players</span>
              </div>
              <div className="flex-grow h-0.5 bg-zinc-800 mx-2 mb-4"></div>
              <div className="flex flex-col items-center gap-1.5">
                <span className="w-7 h-7 rounded-full bg-zinc-800 text-zinc-500 font-bold text-xs flex items-center justify-center">3</span>
                <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider">Game Rules</span>
              </div>
              <div className="flex-grow h-0.5 bg-zinc-800 mx-2 mb-4"></div>
              <div className="flex flex-col items-center gap-1.5">
                <span className="w-7 h-7 rounded-full bg-zinc-800 text-zinc-500 font-bold text-xs flex items-center justify-center">4</span>
                <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider">Start!</span>
              </div>
            </div>

            {/* Room Card Card */}
            <div className="glass-card p-6 md:p-8 rounded-3xl">
              <div className="flex items-center gap-4 mb-6">
                <div className="w-12 h-12 rounded-xl bg-violet-600/20 text-violet-400 flex items-center justify-center border border-violet-500/10">
                  <Play className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-2xl font-bold text-white">Create a Room</h2>
                  <p className="text-zinc-400 text-sm">Set up your game in seconds — no login required</p>
                </div>
              </div>

              <div className="space-y-6">
                {/* 1. Room Name */}
                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2"># Room Name</label>
                  <input
                    type="text"
                    value={setupRoomName}
                    onChange={(e) => setSetupRoomName(e.target.value)}
                    placeholder="Friday Night Games"
                    className="w-full px-4 py-3 rounded-xl bg-zinc-900/80 border border-zinc-800 focus:outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-500 text-zinc-100 text-sm placeholder-zinc-600 transition"
                  />
                  <p className="text-[10px] text-zinc-500 mt-1">Give your room a fun, memorable name</p>
                </div>

                {/* 2. Number of Players */}
                <div>
                  <div className="flex justify-between items-center mb-2">
                    <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">👥 Number of Players</label>
                    <span className="text-sm font-bold bg-violet-600/20 text-violet-400 px-2 py-0.5 rounded-md border border-violet-500/10">{playerCount}</span>
                  </div>
                  <input
                    type="range"
                    min="2"
                    max="10"
                    value={playerCount}
                    onChange={(e) => handlePlayerCountChange(parseInt(e.target.value))}
                    className="w-full accent-violet-600 h-1 bg-zinc-800 rounded-lg cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-zinc-500 mt-1">
                    <span>2 min</span>
                    <span>10 max</span>
                  </div>
                </div>

                {/* 3. Player Names Grid */}
                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-3">✍ Player Names</label>
                  <div className="grid grid-cols-2 gap-3 max-h-48 overflow-y-auto pr-1">
                    {Array.from({ length: playerCount }).map((_, i) => (
                      <div key={i} className="relative flex items-center">
                        <span className="absolute left-3 text-xs font-bold text-violet-400 bg-violet-950/60 rounded-full w-5 h-5 flex items-center justify-center">{i + 1}</span>
                        <input
                          type="text"
                          value={playerNames[i] || ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            setPlayerNames(prev => {
                              const copy = [...prev];
                              copy[i] = val;
                              return copy;
                            });
                          }}
                          placeholder={`Player ${i + 1}`}
                          className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-zinc-900/60 border border-zinc-800/80 focus:outline-none focus:border-violet-500 text-zinc-100 text-sm transition"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* 4. Timer per Turn */}
                <div>
                  <div className="flex items-center gap-1.5 mb-2">
                    <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">⏱ Timer Per Turn</label>
                    <span className="text-[9px] bg-indigo-950 text-indigo-300 font-extrabold px-1.5 py-0.5 rounded uppercase">DEFAULT</span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {[30, 60, 90, 120].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setTurnDuration(sec)}
                        className={`py-2 rounded-xl border text-xs font-bold transition ${
                          turnDuration === sec 
                            ? "bg-violet-600/10 border-violet-500 text-violet-300"
                            : "bg-zinc-900/40 border-zinc-800 text-zinc-500 hover:border-zinc-700"
                        }`}
                      >
                        <span className="block text-sm">{sec}</span>
                        <span className="text-[10px] text-zinc-500 uppercase">sec</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* 5. Rounds */}
                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">🔁 Number of Rounds</label>
                  <div className="grid grid-cols-5 gap-2">
                    {[3, 5, 10, 20, -1].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRounds(r)}
                        className={`py-2.5 rounded-xl border text-xs font-bold transition ${
                          rounds === r 
                            ? "bg-violet-600/10 border-violet-500 text-violet-300"
                            : "bg-zinc-900/40 border-zinc-800 text-zinc-500 hover:border-zinc-700"
                        }`}
                      >
                        {r === -1 ? "∞" : r}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="space-y-3 pt-4 border-t border-zinc-800/40">
                  <button
                    type="button"
                    onClick={handleCreateRoomSubmit}
                    className="w-full py-3.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-bold text-sm tracking-wide shadow-lg shadow-violet-600/20 glow-btn flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-white" />
                    Start Game
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentView("home")}
                    className="w-full py-3.5 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 font-bold text-xs tracking-wide transition flex items-center justify-center gap-1 cursor-pointer"
                  >
                    Cancel Setup
                  </button>
                </div>
              </div>
            </div>

            {/* Bottom Form Summary Bar */}
            <div className="glass-card mt-4 px-6 py-4 rounded-2xl grid grid-cols-4 gap-4 text-center">
              <div>
                <p className="text-sm font-extrabold text-violet-400">{playerCount}</p>
                <p className="text-[9px] font-bold text-zinc-500 uppercase tracking-wider">Players</p>
              </div>
               <div>
                <p className="text-sm font-extrabold text-indigo-400">{rounds === -1 ? "∞" : rounds}</p>
                <p className="text-[9px] font-bold text-zinc-500 uppercase tracking-wider">Rounds</p>
              </div>
              <div>
                <p className="text-sm font-extrabold text-zinc-300">{turnDuration}s</p>
                <p className="text-[9px] font-bold text-zinc-500 uppercase tracking-wider">Per Turn</p>
              </div>
              <div>
                <p className="text-sm font-extrabold text-zinc-300">{rounds === -1 ? "∞" : playerCount * rounds}</p>
                <p className="text-[9px] font-bold text-zinc-500 uppercase tracking-wider">Max Words</p>
              </div>
            </div>
          </motion.div>
        )}

        {/* VIEW 3: JOIN SETUP */}
        {currentView === "join-setup" && (!roomState || !localPlayerName) && (
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full max-w-md"
          >
            <div className="glass-card p-6 md:p-8 rounded-3xl">
              <div className="flex items-center gap-4 mb-6">
                <div className="w-12 h-12 rounded-xl bg-indigo-600/20 text-indigo-400 flex items-center justify-center border border-indigo-500/10">
                  <ArrowRight className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-2xl font-bold text-white">Join a Room</h2>
                  <p className="text-zinc-400 text-sm">Enter the room name to participate</p>
                </div>
              </div>

              {!isJoinNameSelection ? (
                // Step A: Search for Room
                <div className="space-y-6">
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2"># Enter Room Name</label>
                    <input
                      type="text"
                      value={joinRoomNameInput}
                      onChange={(e) => setJoinRoomNameInput(e.target.value)}
                      placeholder="e.g. Friday Night Games"
                      className="w-full px-4 py-3 rounded-xl bg-zinc-900 border border-zinc-800 focus:outline-none focus:border-indigo-500 text-zinc-100 text-sm placeholder-zinc-600 transition"
                    />
                  </div>

                  <div className="space-y-3 pt-4 border-t border-zinc-800/40">
                    <button
                      type="button"
                      onClick={handleJoinSearchSubmit}
                      className="w-full py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm tracking-wide shadow-lg shadow-indigo-600/20 transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      Connect
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrentView("home")}
                      className="w-full py-3.5 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-zinc-400 font-bold text-xs tracking-wide transition flex items-center justify-center cursor-pointer"
                    >
                      Back
                    </button>
                  </div>
                </div>
              ) : (
                // Step B: Select Slot (If Room found)
                <div className="space-y-6">
                  {roomState ? (
                    <div>
                      <p className="text-zinc-400 text-xs font-bold uppercase tracking-wider mb-3">Claim a Player Slot</p>
                      <div className="space-y-2">
                        {roomState.players.map((p, idx) => (
                          <button
                            key={idx}
                            disabled={p.joined}
                            onClick={() => handleSelectSlot(p.name)}
                            className={`w-full p-4 rounded-2xl border text-left flex items-center justify-between transition ${
                              p.joined 
                                ? "bg-zinc-900/20 border-zinc-800/40 text-zinc-600 cursor-not-allowed"
                                : "bg-zinc-900/60 border-zinc-800 text-zinc-200 hover:border-violet-500 hover:bg-violet-950/10 cursor-pointer"
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <span className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center ${
                                p.joined ? "bg-zinc-800 text-zinc-600" : "bg-violet-600 text-white"
                              }`}>
                                {idx + 1}
                              </span>
                              <span className="font-bold text-sm">{p.name}</span>
                              {p.isHost && <Crown className="w-3.5 h-3.5 text-amber-500" />}
                            </div>
                            <span className="text-[10px] font-bold uppercase tracking-wider">
                              {p.joined ? "Taken (Connected)" : "Vacant (Join)"}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="text-center py-6">
                      <div className="w-8 h-8 border-2 border-zinc-700 border-t-indigo-500 rounded-full animate-spin mx-auto mb-4"></div>
                      <p className="text-zinc-400 text-sm">Searching for room &ldquo;{joinRoomNameInput}&rdquo;...</p>
                    </div>
                  )}

                  <div className="pt-4 border-t border-zinc-800/40">
                    <button
                      type="button"
                      onClick={() => {
                        setIsJoinNameSelection(false);
                        handleExitRoom();
                      }}
                      className="w-full py-3.5 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-zinc-400 font-bold text-xs tracking-wide transition flex items-center justify-center cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}

        {/* VIEW 3.5: LOBBY SCREEN */}
        {roomState && localPlayerName && roomState.gameState === "waiting" && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-xl text-center"
          >
            <div className="glass-card p-6 md:p-8 rounded-3xl">
              <div className="flex items-center justify-between pb-4 border-b border-zinc-800/60 mb-6">
                <div className="flex items-center gap-3 text-left">
                  <div className="w-10 h-10 rounded-xl bg-violet-600/20 text-violet-400 flex items-center justify-center border border-violet-500/10">
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-white">Game Lobby</h2>
                    <p className="text-zinc-400 text-xs">Waiting for players to connect</p>
                  </div>
                </div>
                <span className="text-[10px] font-bold bg-violet-600/20 text-violet-400 px-2 py-1 rounded-md border border-violet-500/10">
                  {roomState.players.filter(p => p.joined).length} / {roomState.players.length} Joined
                </span>
              </div>

              {/* Share invite link card */}
              <div className="bg-zinc-900/60 border border-zinc-800 p-4 rounded-2xl mb-6 text-left">
                <label className="block text-[10px] font-bold text-zinc-500 uppercase tracking-wider mb-2">📢 Share Invite Link</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={getInviteLink()}
                    className="flex-grow bg-zinc-950/80 border border-zinc-800/60 px-3 py-2 rounded-xl text-xs text-zinc-400 select-all focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className={`px-4 py-2 rounded-xl font-bold text-xs transition cursor-pointer flex items-center gap-1.5 ${
                      copiedLink
                        ? "bg-emerald-600 text-white"
                        : "bg-violet-600 hover:bg-violet-500 text-white"
                    }`}
                  >
                    {copiedLink ? "Copied!" : "Copy Link"}
                  </button>
                </div>
              </div>

              {/* Connected Players list */}
              <div className="space-y-2 mb-8 text-left max-h-60 overflow-y-auto pr-1">
                <label className="block text-[10px] font-bold text-zinc-500 uppercase tracking-wider mb-2">👥 Player Slots</label>
                {roomState.players.map((p, idx) => {
                  const isMe = p.name?.toLowerCase() === localPlayerName?.toLowerCase();
                  return (
                    <div
                      key={p.name}
                      className={`p-3 rounded-xl border flex items-center justify-between ${
                        p.joined
                          ? "bg-zinc-900/40 border-zinc-800"
                          : "bg-zinc-950/20 border-zinc-900/60 text-zinc-650"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className={`w-5 h-5 rounded-full text-xs font-bold flex items-center justify-center ${
                          p.joined ? "bg-violet-600 text-white" : "bg-zinc-900 text-zinc-600"
                        }`}>
                          {idx + 1}
                        </span>
                        <span className={`font-bold text-sm ${p.joined ? "text-zinc-200" : "text-zinc-600"}`}>
                          {p.name} {isMe && "(You)"}
                        </span>
                        {p.isHost && <Crown className="w-3.5 h-3.5 text-amber-500" />}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5">
                          <span className={`w-1.5 h-1.5 rounded-full ${p.joined ? "bg-emerald-500 animate-pulse" : "bg-zinc-700"}`} />
                          {p.joined ? "Ready" : "Waiting"}
                        </span>
                        {isHost && !p.isHost && (
                          <button
                            type="button"
                            onClick={() => kickPlayer(roomState.roomName, p.name)}
                            title={`Kick ${p.name}`}
                            className="p-1 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-zinc-800/80 transition cursor-pointer"
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Action start buttons */}
              <div className="pt-4 border-t border-zinc-800/40">
                {isHost ? (
                  <button
                    type="button"
                    onClick={() => startGame(roomState.roomName)}
                    className="w-full py-3.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-bold text-sm tracking-wide shadow-lg shadow-violet-600/20 hover:from-violet-500 hover:to-indigo-500 transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-white animate-pulse" />
                    Start Match
                  </button>
                ) : (
                  <div className="flex items-center justify-center gap-2 py-3.5 text-zinc-500 text-sm font-semibold bg-zinc-900/20 border border-zinc-800/40 rounded-xl select-none">
                    <div className="w-4 h-4 border-2 border-zinc-700 border-t-violet-500 rounded-full animate-spin"></div>
                    Waiting for host to start match...
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}

        {/* VIEW 4: GAMEPLAY SCREEN */}
        {roomState && localPlayerName && roomState.gameState === "playing" && (
          <div className="w-full grid grid-cols-1 lg:grid-cols-4 gap-6 items-stretch">
            
            {/* LEFT PANEL: USED WORDS */}
            <div className="lg:col-span-1 glass-card rounded-3xl p-5 flex flex-col max-h-[75vh]">
              <div className="flex items-center justify-between pb-4 border-b border-zinc-800/60 mb-4 flex-shrink-0">
                <h3 className="text-xs font-extrabold text-zinc-400 uppercase tracking-widest">Used Words</h3>
                <span className="text-[10px] font-bold bg-zinc-800 px-2 py-0.5 rounded-md text-zinc-400">
                  {roomState.wordHistory.length} Total
                </span>
              </div>

              {/* Word history cards list */}
              <div className="flex-grow overflow-y-auto space-y-2 pr-1 select-none">
                <AnimatePresence initial={false}>
                  {roomState.wordHistory.map((entry, idx) => {
                    const isDuplicateError = duplicateWordError?.word === entry.word?.toLowerCase();
                    return (
                      <motion.div
                        key={entry.timestamp + entry.word}
                        initial={{ opacity: 0, x: -10, scale: 0.95 }}
                        animate={{ 
                          opacity: 1, 
                          x: 0, 
                          scale: 1,
                          backgroundColor: isDuplicateError ? "rgba(239, 68, 68, 0.15)" : "rgba(255, 255, 255, 0.02)",
                          borderColor: isDuplicateError ? "rgba(239, 68, 68, 0.4)" : "rgba(255, 255, 255, 0.06)"
                        }}
                        transition={{ duration: 0.3 }}
                        className={`p-3 rounded-xl border flex items-center justify-between`}
                      >
                        <div className="flex flex-col">
                          <span className="font-extrabold text-sm text-zinc-100 uppercase tracking-wide">
                            {entry.word}
                          </span>
                          <span className="text-[10px] text-zinc-500">
                            by {entry.player}
                          </span>
                        </div>
                        <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                          isDuplicateError ? "bg-red-500/20 text-red-400" : "bg-violet-600/10 text-violet-400"
                        }`}>
                          {isDuplicateError ? "DUP" : `+${entry.points}`}
                        </span>
                      </motion.div>
                    );
                  })}
                  
                  {roomState.wordHistory.length === 0 && (
                    <div className="h-full flex flex-col items-center justify-center text-center text-zinc-600 py-12">
                      <HelpCircle className="w-8 h-8 mb-2 opacity-30" />
                      <p className="text-xs font-bold uppercase tracking-wider">No words played yet</p>
                      <p className="text-[10px] max-w-xs mt-1">Submit any English word to kick off the chain!</p>
                    </div>
                  )}
                </AnimatePresence>
              </div>

              {/* Bottom statistics panel */}
              <div className="pt-4 border-t border-zinc-800/60 mt-4 flex-shrink-0 flex items-center justify-between text-[10px] text-zinc-500 font-bold uppercase tracking-wider">
                <span>Words played</span>
                <span>{roomState.wordHistory.length} / {roomState.players.length * roomState.rounds} max</span>
              </div>
            </div>

            {/* CENTER PANEL: GAME AREA */}
            <div className="lg:col-span-2 flex flex-col gap-6">
              
              {/* Turn Banner */}
              <div className="glass-card rounded-3xl p-5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-violet-600/10 text-violet-400 border border-violet-500/20 flex items-center justify-center font-bold">
                    {roomState.players[roomState.activePlayerIndex]?.name.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-zinc-200">
                      {isMyTurn ? "Your Turn!" : `${roomState.players[roomState.activePlayerIndex]?.name}'s Turn`}
                    </h3>
                    <p className="text-xs text-zinc-500">
                      {isMyTurn ? "Type a word to continue the chain..." : "Currently thinking..."}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-indigo-950/40 text-indigo-300 border border-indigo-900/30 border-dashed">
                    Round {roomState.currentRound} {roomState.rounds === -1 ? "(∞)" : `of ${roomState.rounds}`}
                  </span>
                  {isHost && (
                    <>
                      <button
                        type="button"
                        onClick={() => togglePause(roomState.roomName)}
                        className={`text-xs font-bold px-2.5 py-1 rounded-full border transition cursor-pointer flex items-center gap-1 ${
                          roomState.isPaused 
                            ? "bg-emerald-950/40 text-emerald-300 border-emerald-900/30 hover:bg-emerald-900/40" 
                            : "bg-amber-950/40 text-amber-300 border-amber-900/30 hover:bg-amber-900/40"
                        }`}
                      >
                        {roomState.isPaused ? (
                          <>
                            <Play className="w-3 h-3 fill-emerald-300" /> Resume
                          </>
                        ) : (
                          <>
                            <Pause className="w-3 h-3 fill-amber-300" /> Pause
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => endMatch(roomState.roomName)}
                        className="text-xs font-bold px-2.5 py-1 rounded-full bg-red-950/40 text-red-300 border border-red-900/30 hover:bg-red-900/40 transition cursor-pointer"
                      >
                        Stop Game
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Console Game Engine Card */}
              <div className="glass-card rounded-3xl p-6 md:p-8 flex-grow flex flex-col items-center justify-center text-center relative overflow-hidden min-h-[400px]">
                
                {/* Turn Timer Circle */}
                <div className="relative w-28 h-28 mb-6 flex items-center justify-center flex-shrink-0 select-none">
                  <svg className="timer-svg w-full h-full" viewBox="0 0 100 100">
                    <circle className="timer-circle-bg" cx="50" cy="50" r="44" strokeWidth="8" />
                    <circle 
                      className="timer-circle-val" 
                      cx="50" 
                      cy="50" 
                      r="44" 
                      strokeWidth="8"
                      strokeDasharray={2 * Math.PI * 44}
                      strokeDashoffset={(2 * Math.PI * 44) * (1 - timer / roomState.turnDuration)}
                    />
                    <defs>
                      <linearGradient id="timerGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#c084fc" />
                        <stop offset="100%" stopColor="#6366f1" />
                      </linearGradient>
                    </defs>
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    {roomState.isPaused ? (
                      <>
                        <span className="text-sm font-black tracking-wider text-amber-400 animate-pulse uppercase">Paused</span>
                      </>
                    ) : (
                      <>
                        <span className="text-3xl font-extrabold tracking-tight text-white">{timer}</span>
                        <span className="text-[9px] uppercase font-bold text-zinc-500 tracking-wider">Seconds</span>
                      </>
                    )}
                  </div>
                </div>

                {/* Previous Word representation (Large) */}
                <div className="mb-6 w-full px-4">
                  <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-1.5">Previous Word</p>
                  {previousWordEntry ? (
                    <div className="flex flex-col items-center">
                      <div className="relative inline-block">
                        <span className="text-4xl md:text-5xl font-black text-white uppercase tracking-wider glow-text-purple">
                          {previousWordEntry.word}
                        </span>
                        <span className="absolute -top-3 -right-8 bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[9px] font-black px-1.5 py-0.5 rounded-md">
                          +{previousWordEntry.points}
                        </span>
                      </div>
                      <p className="text-[10px] text-zinc-500 mt-1">
                        by {previousWordEntry.player} — {previousWordEntry.word.length} letters
                      </p>
                    </div>
                  ) : (
                    <div>
                      <span className="text-3xl md:text-4xl font-extrabold text-zinc-500 tracking-tight uppercase select-none">
                        STARTING WORD
                      </span>
                      <p className="text-[10px] text-zinc-500 mt-1">Enter any valid word to start the match</p>
                    </div>
                  )}
                </div>

                {/* Target Letter Keycap */}
                {previousWordEntry && (
                  <div className="mb-8 flex flex-col items-center">
                    <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">Word Must Start With</p>
                    <div className="relative">
                      <div className="absolute inset-0 bg-violet-600/20 rounded-2xl blur-md"></div>
                      <div className="w-16 h-16 rounded-2xl bg-zinc-900 border border-violet-500/40 shadow-inner flex items-center justify-center font-black text-3xl text-violet-400 relative z-10 select-none">
                        {requiredLetter}
                      </div>
                    </div>
                  </div>
                )}

                {/* Input Text Form */}
                <form onSubmit={handleWordSubmit} className="w-full max-w-md mt-auto">
                  <div className="relative flex items-center">
                    <input
                      ref={inputRef}
                      disabled={!isMyTurn || isSubmitting || roomState.isPaused}
                      type="text"
                      value={inputWord}
                      onChange={(e) => setInputWord(e.target.value)}
                      placeholder={
                        roomState.isPaused
                          ? "Game is currently paused..."
                          : isMyTurn 
                            ? isSubmitting
                              ? "Submitting word..."
                              : previousWordEntry 
                                ? `Enter a word starting with ${requiredLetter}...`
                                : "Enter any English word..."
                            : `Waiting for ${roomState.players[roomState.activePlayerIndex]?.name}...`
                      }
                      className={`w-full px-5 py-4 pl-12 pr-16 rounded-2xl border text-zinc-100 text-sm focus:outline-none transition ${
                        isMyTurn && !isSubmitting && !roomState.isPaused
                          ? "bg-zinc-900/90 border-violet-500/30 focus:border-violet-500 focus:ring-1 focus:ring-violet-500/50 glow-border" 
                          : "bg-zinc-900/30 border-zinc-800/80 text-zinc-500 cursor-not-allowed"
                      }`}
                    />
                    
                    {/* Left Icon inside Input */}
                    <div className="absolute left-4 text-zinc-500">
                      {isMyTurn && !isSubmitting && !roomState.isPaused ? (
                        <div className="text-violet-400 font-extrabold text-sm">{requiredLetter || "?"}</div>
                      ) : (
                        <User className="w-4 h-4 text-zinc-600" />
                      )}
                    </div>

                    {/* Submit Button inside Input */}
                    <div className="absolute right-2">
                      <button
                        type="submit"
                        disabled={!isMyTurn || !inputWord.trim() || isSubmitting || roomState.isPaused}
                        className={`p-2.5 rounded-xl transition flex items-center justify-center cursor-pointer ${
                          isMyTurn && inputWord.trim() && !isSubmitting && !roomState.isPaused
                            ? "bg-violet-600 text-white hover:bg-violet-500 shadow-md shadow-violet-600/20"
                            : "bg-zinc-800 text-zinc-600 cursor-not-allowed"
                        }`}
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  
                  <div className="flex justify-between items-center text-[10px] text-zinc-500 font-bold uppercase tracking-wider mt-2.5 px-1 select-none">
                    <span>Press <kbd className="bg-zinc-800 px-1 py-0.5 rounded text-[8px] text-zinc-400 border border-zinc-700">Enter</kbd> to submit</span>
                    <span>Min. 3 letters</span>
                  </div>
                </form>

              </div>

              {/* Bottom history ribbon chain */}
              {roomState.wordHistory.length > 0 && (
                <div className="glass-card rounded-2xl p-4 overflow-x-auto whitespace-nowrap scrollbar-thin select-none">
                  <div className="flex items-center gap-2 text-xs font-bold tracking-wide">
                    {roomState.wordHistory.slice(0, 8).reverse().map((entry, idx) => (
                      <React.Fragment key={idx}>
                        <span className="px-2.5 py-1 rounded-lg bg-zinc-900/60 text-zinc-400 border border-zinc-800/60 uppercase">
                          {entry.word}
                        </span>
                        {idx < Math.min(8, roomState.wordHistory.length) - 1 && (
                          <span className="text-zinc-600">❯</span>
                        )}
                      </React.Fragment>
                    ))}
                    {roomState.wordHistory.length > 8 && (
                      <span className="text-zinc-600">❯ ...</span>
                    )}
                    {isMyTurn && (
                      <>
                        <span className="text-violet-500 animate-pulse">❯</span>
                        <span className="px-2.5 py-1 rounded-lg border border-dashed border-violet-500/40 text-violet-400 bg-violet-950/10 uppercase animate-pulse">
                          {requiredLetter ? `${requiredLetter}___` : "Word___"}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT PANEL: SCOREBOARD */}
            <div className="lg:col-span-1 glass-card rounded-3xl p-5 flex flex-col max-h-[75vh]">
              <div className="flex items-center justify-between pb-4 border-b border-zinc-800/60 mb-4 flex-shrink-0">
                <h3 className="text-xs font-extrabold text-zinc-400 uppercase tracking-widest">Scoreboard</h3>
                <span className="text-[10px] font-bold bg-violet-600/10 text-violet-400 px-2 py-0.5 rounded-md border border-violet-500/10">Leaderboard</span>
              </div>

              {/* Leading player highlight card */}
              {roomState.players.length > 0 && (
                <div className="bg-amber-950/20 border border-amber-500/20 p-3.5 rounded-2xl flex items-center justify-between mb-4 flex-shrink-0 select-none">
                  <div>
                    <p className="text-[8px] font-black text-amber-500 uppercase tracking-widest flex items-center gap-1">
                      <Crown className="w-3 h-3 text-amber-500" />
                      Leading
                    </p>
                    <h4 className="font-extrabold text-sm text-zinc-100">
                      {[...roomState.players].sort((a, b) => b.score - a.score)[0]?.name}
                    </h4>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-black text-amber-400">
                      {[...roomState.players].sort((a, b) => b.score - a.score)[0]?.score} pts
                    </p>
                  </div>
                </div>
              )}

              {/* Score list */}
              <div className="flex-grow overflow-y-auto space-y-2 pr-1 select-none">
                {roomState.players.map((p, index) => {
                  const isActive = index === roomState.activePlayerIndex;
                  const isOnline = p.joined;
                  const initials = p.name.substring(0, 2).toUpperCase();

                  return (
                    <div
                      key={p.name}
                      className={`p-3 rounded-xl border flex items-center justify-between transition ${
                        isActive 
                          ? "bg-violet-950/20 border-violet-500/40 shadow-inner"
                          : "bg-zinc-900/30 border-zinc-800/60"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-[10px] font-extrabold text-zinc-500 w-3">
                          {index + 1}
                        </span>
                        
                        <div className="relative">
                          <div className={`w-8 h-8 rounded-lg font-extrabold text-xs flex items-center justify-center ${
                            isActive 
                              ? "bg-gradient-to-tr from-violet-600 to-indigo-600 text-white" 
                              : "bg-zinc-800 text-zinc-400"
                          }`}>
                            {initials}
                          </div>
                          
                          {/* Live connection dot status */}
                          <span className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-zinc-950 ${
                            isOnline ? "bg-emerald-500 animate-pulse" : "bg-zinc-600"
                          }`} />
                        </div>

                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className={`text-sm font-bold ${isActive ? "text-white" : "text-zinc-300"}`}>
                              {p.name}
                            </span>
                            {p.name?.toLowerCase() === localPlayerName?.toLowerCase() && (
                              <span className="text-[8px] bg-zinc-800 text-zinc-400 font-extrabold px-1 rounded uppercase">You</span>
                            )}
                          </div>
                          <span className="text-[9px] text-zinc-500 block">
                            {p.turnsCorrect} / {p.turnsPlayed} correct
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <span className="font-extrabold text-sm text-zinc-100">
                            {p.score}
                          </span>
                          <span className="text-[9px] font-bold text-zinc-500 block uppercase">
                            Pts
                          </span>
                        </div>
                        {isHost && !p.isHost && (
                          <button
                            type="button"
                            onClick={() => kickPlayer(roomState.roomName, p.name)}
                            title={`Kick ${p.name}`}
                            className="p-1 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-zinc-800 transition cursor-pointer flex items-center justify-center"
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Bottom statistics panel */}
              <div className="pt-4 border-t border-zinc-800/60 mt-4 flex-shrink-0 grid grid-cols-2 gap-2 text-[10px] text-zinc-500 font-bold uppercase tracking-wider">
                <div>
                  <span className="text-zinc-600">Longest Word:</span>{" "}
                  <span className="text-zinc-300 normal-case">
                    {roomState.wordHistory.length > 0 
                      ? [...roomState.wordHistory].sort((a, b) => b.word.length - a.word.length)[0].word
                      : "None"}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-zinc-600">Turns Left:</span>{" "}
                  <span className="text-zinc-300">
                    {Math.max(0, (roomState.players.length * roomState.rounds) - roomState.wordHistory.length)}
                  </span>
                </div>
              </div>
            </div>

          </div>
        )}

        {/* VIEW 5: END GAME SCREEN */}
        {roomState && localPlayerName && roomState.gameState === "ended" && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-xl text-center"
          >
            <div className="glass-card p-6 md:p-8 rounded-3xl">
              
              {/* Winner Cup Icon */}
              <div className="relative inline-block mb-6 select-none">
                <div className="absolute inset-0 bg-amber-500/25 rounded-full blur-2xl pulse-glow"></div>
                <div className="w-20 h-20 rounded-2xl bg-gradient-to-tr from-amber-500 to-yellow-400 flex items-center justify-center shadow-lg border border-amber-500/20 relative z-10">
                  <Trophy className="w-10 h-10 text-white fill-white/20" />
                </div>
              </div>

              <h2 className="text-3xl md:text-4xl font-extrabold text-white mb-2">Game Over!</h2>
              
              {/* Winner Display */}
              {roomState.players.length > 0 && (
                <div className="mb-6">
                  <p className="text-zinc-400 text-sm font-medium mb-1">Winning Player</p>
                  <p className="text-2xl md:text-3xl font-black text-amber-400 glow-text-purple uppercase tracking-wide">
                    {[...roomState.players].sort((a, b) => b.score - a.score)[0]?.name}
                  </p>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    with {[...roomState.players].sort((a, b) => b.score - a.score)[0]?.score} points
                  </p>
                </div>
              )}

              {/* Leaderboard Summary list */}
              <div className="space-y-2 mb-8 text-left max-h-60 overflow-y-auto pr-1 select-none">
                <p className="text-zinc-500 text-[10px] font-bold uppercase tracking-wider mb-2">Final Scoreboard</p>
                {[...roomState.players].sort((a, b) => b.score - a.score).map((p, idx) => (
                  <div 
                    key={p.name}
                    className={`p-3 rounded-xl border flex items-center justify-between ${
                      idx === 0 
                        ? "bg-amber-950/20 border-amber-500/30" 
                        : "bg-zinc-900/40 border-zinc-800/80"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className={`w-5 h-5 rounded-full text-xs font-bold flex items-center justify-center ${
                        idx === 0 ? "bg-amber-500 text-black" : "bg-zinc-850 text-zinc-500 border border-zinc-800"
                      }`}>
                        {idx + 1}
                      </span>
                      <div>
                        <span className="font-extrabold text-sm text-zinc-200">{p.name}</span>
                        <span className="text-[9px] text-zinc-500 block">
                          {p.turnsCorrect} successful connections
                        </span>
                      </div>
                    </div>
                    <span className={`font-extrabold text-sm ${idx === 0 ? "text-amber-400" : "text-zinc-300"}`}>
                      {p.score} pts
                    </span>
                  </div>
                ))}
              </div>

              {/* Action Buttons */}
              <div className="pt-4 border-t border-zinc-800/40">
                {isHost ? (
                  <div className="grid grid-cols-2 gap-4">
                    <button
                      onClick={() => restartGame(roomState.roomName)}
                      className="py-3.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-bold text-sm tracking-wide shadow-lg shadow-violet-600/20 hover:from-violet-500 hover:to-indigo-500 transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Play Again
                    </button>
                    <button
                      onClick={handleExitRoom}
                      className="py-3.5 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-zinc-400 font-bold text-xs tracking-wide transition flex items-center justify-center cursor-pointer"
                    >
                      New Game
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={handleGuestLeave}
                    className="w-full py-3.5 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-250 font-bold text-xs tracking-wide transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Home className="w-4 h-4" />
                    Back to Home
                  </button>
                )}
              </div>

            </div>
          </motion.div>
        )}

      </main>
    </div>
  );
}
