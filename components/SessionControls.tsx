"use client";

import { useEffect, useRef, useState } from "react";
import { useMachine } from "@xstate/react";
import { getSocket } from "../lib/socketClient";
import { Button } from "./ui/Button";
import { recordingMachine } from "../lib/recordingMachine";
import { CHUNK_INTERVAL_MS, CHUNK_INTERVAL_SECONDS } from "../lib/constants";

const RECONNECT_DELAY_MS = 2000;

type Mode = "microphone" | "tab";

type Props = {
    sessionId: string | null;
    onSessionId: (id: string) => void;
    onState: (state: string) => void;
    onTranscript: (text: string, options?: { replace?: boolean }) => void;
};

export function SessionControls({ sessionId, onSessionId, onState, onTranscript }: Props) {
    const [state, send] = useMachine(recordingMachine);
    const [mode, setMode] = useState<Mode>("microphone");
    const [recordingTime, setRecordingTime] = useState(0);
    const [nextChunkIn, setNextChunkIn] = useState(CHUNK_INTERVAL_SECONDS);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const socketRef = useRef(getSocket());
    const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const timerRef = useRef<NodeJS.Timeout | null>(null);
    const chunkIntervalRef = useRef<NodeJS.Timeout | null>(null);
    const isStoppingRef = useRef(false);

    // Sync XState machine state with parent component
    useEffect(() => {
        onState(state.value as string);
    }, [state.value, onState]);

    // Socket.io event handlers
    useEffect(() => {
        const socket = socketRef.current;
        socket.on("state", onState);
        socket.on("transcript", (payload: { text: string }) => onTranscript(payload.text));
        socket.on("completed", ({ transcript, summary }) => {
            send({ type: "PROCESSING_COMPLETE" });
            onTranscript(`${transcript}\n---\n${summary}`, { replace: true });
        });
        return () => {
            socket.off("state");
            socket.off("transcript");
            socket.off("completed");
        };
    }, [onState, onTranscript, send]);

    async function startSession() {
        try {
            const response = await fetch("/api/sessions", {
                method: "POST",
                body: JSON.stringify({ userId: "demo-user" })
            });
            const { sessionId: newId } = await response.json();
            onSessionId(newId);
            onTranscript("", { replace: true });
            send({ type: "START", sessionId: newId });
            socketRef.current.emit("start", { sessionId: newId, userId: "demo-user" });
            await startRecording(newId);
        } catch (error) {
            console.error("Failed to start session:", error);
            const errorMsg = error instanceof Error ? error.message : "Unknown error";
            send({ type: "ERROR", error: errorMsg });
            alert(`Failed to start recording: ${errorMsg}`);
        }
    }

    async function startRecording(id: string, isReconnect = false) {
        try {
            console.log(`🎙️ ${isReconnect ? "Reconnecting" : "Requesting"} ${mode} access...`);
            
            let stream: MediaStream;
            
            if (mode === "tab") {
                // Request video+audio, but we'll only use audio tracks
                // Some browsers require video:true even for audio-only capture
                const displayStream = await navigator.mediaDevices.getDisplayMedia({
                    video: true,
                    audio: {
                        echoCancellation: false,
                        noiseSuppression: false,
                        autoGainControl: false
                    }
                });
                
                // Extract only audio tracks
                const audioTracks = displayStream.getAudioTracks();
                if (audioTracks.length === 0) {
                    displayStream.getTracks().forEach(track => track.stop());
                    throw new Error("No audio track available. Make sure 'Share audio' is checked when selecting a tab.");
                }
                
                // Create audio-only stream
                stream = new MediaStream(audioTracks);
                
                // Stop video tracks immediately (we don't need them)
                displayStream.getVideoTracks().forEach(track => track.stop());
            } else {
                stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            }

            console.log(`✅ ${mode} access granted, starting MediaRecorder...`);
            
            // Send permissions granted event
            if (isReconnect) {
                send({ type: "RECONNECT_SUCCESS", stream });
            } else {
                send({ type: "PERMISSIONS_GRANTED", stream });
            }

            const mediaRecorder = new MediaRecorder(stream, { mimeType: "audio/webm;codecs=opus" });
            mediaRecorderRef.current = mediaRecorder;
            const socket = socketRef.current;
            const userSessionId = id;

            // Handle device disconnection or stream interruption with auto-reconnect
            stream.getTracks().forEach((track) => {
                track.onended = () => {
                    console.warn(`⚠️ ${mode} track ended unexpectedly`);
                    
                    if (mediaRecorder.state !== "inactive") {
                        mediaRecorder.stop();
                    }
                    
                    // Trigger state machine stream interruption (will attempt auto-reconnect)
                    send({ type: "STREAM_INTERRUPTED" });
                    
                    const reason = mode === "tab" 
                        ? "Tab sharing stopped. Attempting to reconnect..."
                        : "Microphone disconnected. Attempting to reconnect...";
                    
                    console.log(`🔄 ${reason}`);
                    
                    // Attempt auto-reconnect after delay
                    reconnectTimeoutRef.current = setTimeout(() => {
                        attemptReconnect(userSessionId);
                    }, RECONNECT_DELAY_MS);
                };
            });

            mediaRecorder.ondataavailable = async (event) => {
                if (event.data.size > 0) {
                    const buffer = await event.data.arrayBuffer();
                    socket.emit("audio-chunk", { sessionId: userSessionId, chunk: buffer });
                }
            };

            mediaRecorder.onerror = (event) => {
                console.error("MediaRecorder error:", event);
                send({ type: "ERROR", error: "Recording error occurred" });
                alert("Recording error occurred. Please try again.");
            };

            mediaRecorder.onstop = () => {
                // Only stop tracks if this is a final stop, not a chunk cycle
                if (isStoppingRef.current) {
                    stream.getTracks().forEach((track) => track.stop());
                }
            };

            // Function to cycle recording (stop + restart) to ensure each chunk has WebM headers
            const startChunk = () => {
                if (mediaRecorder.state === "inactive") return;
                
                // Stop current chunk (triggers ondataavailable)
                if (mediaRecorder.state === "recording") {
                    mediaRecorder.stop();
                }
                
                // Restart immediately for next chunk
                setTimeout(() => {
                    if (mediaRecorder.state === "inactive" && stream.active) {
                        mediaRecorder.start();
                        // Schedule next cycle
                        chunkIntervalRef.current = setTimeout(startChunk, CHUNK_INTERVAL_MS);
                    }
                }, 100); // Small delay to ensure clean stop
            };
            
            // Start first chunk
            mediaRecorder.start();
            
            // Schedule first cycle
            chunkIntervalRef.current = setTimeout(startChunk, CHUNK_INTERVAL_MS);
            
            // Start recording timer
            setRecordingTime(0);
            setNextChunkIn(CHUNK_INTERVAL_SECONDS);
            
            timerRef.current = setInterval(() => {
                setRecordingTime(prev => prev + 1);
                setNextChunkIn(prev => {
                    const next = prev - 1;
                    return next <= 0 ? CHUNK_INTERVAL_SECONDS : next;
                });
            }, 1000);
        } catch (error) {
            console.error("Media recording error:", error);
            const errorMsg = mode === "tab" 
                ? "Tab sharing was denied or not supported. Please allow tab sharing and ensure you're using a modern browser."
                : "Microphone access was denied. Please allow microphone permissions in your browser.";
            
            if (isReconnect) {
                send({ type: "RECONNECT_FAILED" });
            } else {
                send({ type: "PERMISSIONS_DENIED", error: errorMsg });
            }
            throw new Error(errorMsg);
        }
    }

    async function attemptReconnect(sessionId: string) {
        console.log(`🔄 Attempting to reconnect (attempt ${state.context.retryCount + 1}/${state.context.maxRetries})...`);
        
        try {
            await startRecording(sessionId, true);
            console.log("✅ Reconnection successful!");
        } catch (error) {
            console.error("❌ Reconnection failed:", error);
            send({ type: "RECONNECT_FAILED" });
            
            // Check if we've exhausted retries
            if (state.context.retryCount >= state.context.maxRetries) {
                alert(
                    `Failed to reconnect after ${state.context.maxRetries} attempts. ` +
                    `Session will be completed with data captured up to this point.`
                );
                // Auto-complete session
                if (sessionId) {
                    socketRef.current.emit("stop", { sessionId });
                }
            } else {
                // Schedule another retry
                reconnectTimeoutRef.current = setTimeout(() => {
                    attemptReconnect(sessionId);
                }, RECONNECT_DELAY_MS);
            }
        }
    }

    function pauseRecording() {
        mediaRecorderRef.current?.pause();
        if (sessionId) socketRef.current.emit("pause", { sessionId });
        send({ type: "PAUSE" });
    }

    function resumeRecording() {
        mediaRecorderRef.current?.resume();
        if (sessionId) socketRef.current.emit("resume", { sessionId });
        send({ type: "RESUME" });
    }

    function stopRecording() {
        // Clear any pending reconnect attempts
        if (reconnectTimeoutRef.current) {
            clearTimeout(reconnectTimeoutRef.current);
            reconnectTimeoutRef.current = null;
        }
        
        // Clear timer
        if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
        }
        
        if (chunkIntervalRef.current) {
            clearTimeout(chunkIntervalRef.current);
            chunkIntervalRef.current = null;
        }

        // Mark as final stop so onstop handler stops tracks
        isStoppingRef.current = true;
        mediaRecorderRef.current?.stop();
        if (sessionId) socketRef.current.emit("stop", { sessionId });
        send({ type: "STOP" });
        
        // Reset flag for next session
        setTimeout(() => {
            isStoppingRef.current = false;
        }, 500);
    }

    const isIdle = state.matches("idle") || state.matches("completed") || state.matches("error");
    const isRecording = state.matches("recording");
    const isPaused = state.matches("paused");
    const isReconnecting = state.matches("reconnecting");
    const canStart = state.matches("idle") || state.matches("completed") || state.matches("error");

    return (
        <div className="group relative overflow-hidden rounded-xl border border-gray-200 bg-gradient-to-br from-white to-gray-50 p-6 shadow-lg transition-all hover:shadow-xl dark:border-gray-800 dark:from-gray-900 dark:to-gray-900/50">
            {/* Animated background gradient */}
            <div className="absolute inset-0 bg-gradient-to-br from-primary-500/5 via-purple-500/5 to-pink-500/5 opacity-0 transition-opacity group-hover:opacity-100"></div>
            
            <div className="relative z-10 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="space-y-3">
                        <div className="flex items-center gap-2">
                            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-red-500 to-pink-500 shadow-lg">
                                <span className="text-xl">🎙️</span>
                            </div>
                            <div>
                                <p className="text-sm font-bold text-gray-900 dark:text-white">Audio Source</p>
                                <p className="text-xs text-gray-500 dark:text-gray-400">Choose your input</p>
                            </div>
                        </div>
                        
                        <div className="flex gap-3 text-sm">
                            <label className={`flex items-center gap-2 cursor-pointer rounded-lg px-4 py-2 transition-all ${
                                mode === "microphone" 
                                    ? "bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300 shadow-md" 
                                    : "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
                            } ${!isIdle ? "opacity-50 cursor-not-allowed" : ""}`}>
                                <input
                                    type="radio"
                                    name="source"
                                    value="microphone"
                                    checked={mode === "microphone"}
                                    onChange={() => setMode("microphone")}
                                    disabled={!isIdle}
                                    className="hidden"
                                />
                                <span className="text-base">🎤</span>
                                <span className="font-medium">Microphone</span>
                            </label>
                            <label className={`flex items-center gap-2 cursor-pointer rounded-lg px-4 py-2 transition-all ${
                                mode === "tab" 
                                    ? "bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300 shadow-md" 
                                    : "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
                            } ${!isIdle ? "opacity-50 cursor-not-allowed" : ""}`}>
                                <input 
                                    type="radio" 
                                    name="source" 
                                    value="tab" 
                                    checked={mode === "tab"} 
                                    onChange={() => setMode("tab")}
                                    disabled={!isIdle}
                                    className="hidden"
                                />
                                <span className="text-base">🖥️</span>
                                <span className="font-medium">Tab Audio</span>
                            </label>
                        </div>
                    </div>
                    
                    <div className="flex gap-3">
                        {canStart && (
                            <Button 
                                onClick={startSession} 
                                variant="primary"
                                className="bg-gradient-to-r from-primary-600 to-purple-600 hover:from-primary-700 hover:to-purple-700 shadow-lg shadow-primary-500/50 text-white font-bold"
                            >
                                <span className="mr-2">▶️</span>
                                {state.matches("error") ? "🔄 Retry" : "Start Session"}
                            </Button>
                        )}
                        {(isRecording || isPaused || isReconnecting) && (
                            <>
                                {isRecording && (
                                    <Button 
                                        onClick={pauseRecording} 
                                        variant="secondary" 
                                        disabled={isReconnecting}
                                        className="bg-yellow-100 text-yellow-700 hover:bg-yellow-200 dark:bg-yellow-900/30 dark:text-yellow-300 dark:hover:bg-yellow-900/50 border-0"
                                    >
                                        <span className="mr-2">⏸️</span>
                                        Pause
                                    </Button>
                                )}
                                {isPaused && (
                                    <Button 
                                        onClick={resumeRecording} 
                                        variant="secondary"
                                        className="bg-green-100 text-green-700 hover:bg-green-200 dark:bg-green-900/30 dark:text-green-300 dark:hover:bg-green-900/50 border-0"
                                    >
                                        <span className="mr-2">▶️</span>
                                        Resume
                                    </Button>
                                )}
                                <Button 
                                    onClick={stopRecording} 
                                    variant="destructive" 
                                    disabled={isReconnecting}
                                    className="bg-gradient-to-r from-red-600 to-pink-600 hover:from-red-700 hover:to-pink-700 shadow-lg shadow-red-500/50"
                                >
                                    <span className="mr-2">⏹️</span>
                                    Stop
                                </Button>
                            </>
                        )}
                    </div>
                </div>
                
                {/* Status messages */}
                <div className="space-y-2 text-xs">
                    <div className="flex items-start gap-2 rounded-lg bg-blue-50 px-3 py-2 dark:bg-blue-900/20">
                        <span className="text-sm">ℹ️</span>
                        <p className="text-blue-700 dark:text-blue-300 leading-relaxed">
                            Live audio transcription and summary
                        </p>
                    </div>
                    
                    {isReconnecting && (
                        <div className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 dark:bg-amber-900/20 animate-pulse">
                            <span className="text-sm">🔄</span>
                            <p className="text-amber-700 dark:text-amber-300 font-medium">
                                Reconnecting... (Attempt {state.context.retryCount}/{state.context.maxRetries})
                            </p>
                        </div>
                    )}
                    
                    {state.context.errorMessage && state.matches("error") && (
                        <div className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 dark:bg-red-900/20">
                            <span className="text-sm">❌</span>
                            <p className="text-red-700 dark:text-red-300 font-medium leading-relaxed">
                                {state.context.errorMessage}
                            </p>
                        </div>
                    )}
                    
                    {isRecording && (
                        <div className="space-y-2">
                            <div className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 dark:bg-red-900/20 animate-pulse-slow">
                                <span className="inline-flex h-2 w-2 rounded-full bg-red-600 dark:bg-red-400 animate-pulse"></span>
                                <p className="text-red-700 dark:text-red-300 font-bold uppercase text-[10px] tracking-wider">
                                    Recording in progress
                                </p>
                                <span className="ml-auto font-mono text-xs text-red-700 dark:text-red-300">
                                    {Math.floor(recordingTime / 60)}:{(recordingTime % 60).toString().padStart(2, '0')}
                                </span>
                            </div>
                            <div className="flex items-center gap-2 rounded-lg bg-blue-50 px-3 py-2 dark:bg-blue-900/20">
                                <span className="text-sm">⏱️</span>
                                <p className="text-blue-700 dark:text-blue-300 text-xs">
                                    Next chunk in: <span className="font-mono font-bold">{nextChunkIn}s</span>
                                </p>
                                {nextChunkIn <= 5 && (
                                    <span className="ml-auto text-xs text-blue-700 dark:text-blue-300 animate-pulse">
                                        Processing soon...
                                    </span>
                                )}
                            </div>
                            {recordingTime < CHUNK_INTERVAL_SECONDS && (
                                <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 dark:bg-amber-900/20">
                                    <span className="text-sm">⚠️</span>
                                    <p className="text-amber-700 dark:text-amber-300 text-xs leading-relaxed">
                                        <strong>Wait at least {CHUNK_INTERVAL_SECONDS} seconds</strong> before stopping to capture audio. Transcription happens every {CHUNK_INTERVAL_SECONDS}s.
                                    </p>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
