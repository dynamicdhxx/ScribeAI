"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "./ui/Button";

const MAX_DISPLAY_CHARS = 2000; // Show last 2000 characters for UI performance

/**
 * TranscriptPanel component optimized for long-duration sessions (1+ hours)
 * 
 * Features:
 * - Bounded display (last 2000 chars) to prevent UI lag
 * - Auto-scroll with smooth behavior
 * - Download full transcript functionality
 * - Character count indicator
 * 
 * @remarks Memory-efficient: Only renders last 2000 chars even for 4-hour sessions
 */
export function TranscriptPanel({ transcript }: { transcript: string }) {
    const [displayText, setDisplayText] = useState("");
    const ref = useRef<HTMLDivElement | null>(null);
    const fullTranscriptRef = useRef<string>("");

    useEffect(() => {
        // Store full transcript for download
        fullTranscriptRef.current = transcript;

        // Display only last N characters (prevents React slowdown)
        const limited = transcript.length > MAX_DISPLAY_CHARS
            ? "..." + transcript.slice(-MAX_DISPLAY_CHARS)
            : transcript;
        setDisplayText(limited);

        // Auto-scroll to bottom
        if (ref.current) {
            ref.current.scrollTop = ref.current.scrollHeight;
        }
    }, [transcript]);

    const downloadFullTranscript = () => {
        const blob = new Blob([fullTranscriptRef.current], { type: "text/plain" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `transcript-${Date.now()}.txt`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const charCount = fullTranscriptRef.current.length;
    const isLongSession = charCount > MAX_DISPLAY_CHARS;

    return (
        <div className="group relative overflow-hidden rounded-xl border border-gray-200 bg-gradient-to-br from-white to-gray-50 p-6 shadow-lg transition-all hover:shadow-xl dark:border-gray-800 dark:from-gray-900 dark:to-gray-900/50">
            {/* Animated background gradient */}
            <div className="absolute inset-0 bg-gradient-to-br from-blue-500/5 via-purple-500/5 to-pink-500/5 opacity-0 transition-opacity group-hover:opacity-100"></div>
            
            <div className="relative z-10">
                <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-primary-500 to-purple-500 shadow-lg">
                            <span className="text-xl">📝</span>
                        </div>
                        <div>
                            <p className="text-base font-bold text-gray-900 dark:text-white">Live Transcript</p>
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                {isLongSession 
                                    ? `📊 ${MAX_DISPLAY_CHARS.toLocaleString()} of ${charCount.toLocaleString()} chars`
                                    : `📊 ${charCount.toLocaleString()} characters`
                                }
                            </p>
                        </div>
                    </div>
                    {charCount > 0 && (
                        <Button
                            variant="secondary"
                            onClick={downloadFullTranscript}
                            className="text-xs bg-primary-100 text-primary-700 hover:bg-primary-200 dark:bg-primary-900/30 dark:text-primary-300 dark:hover:bg-primary-900/50 border-0 shadow-sm"
                        >
                            💾 Download
                        </Button>
                    )}
                </div>
                
                <div
                    ref={ref}
                    className="relative mt-4 max-h-96 overflow-y-auto rounded-lg border border-gray-200 bg-white p-4 whitespace-pre-wrap text-sm leading-relaxed text-gray-800 shadow-inner dark:border-gray-700 dark:bg-gray-800/50 dark:text-gray-200"
                    style={{ 
                        scrollbarWidth: 'thin',
                        scrollbarColor: 'rgb(147 197 253) transparent'
                    }}
                >
                    {displayText ? (
                        <span className="text-gray-900 dark:text-gray-100">{displayText}</span>
                    ) : (
                        <div className="flex flex-col items-center justify-center py-12 text-gray-400">
                            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800">
                                <span className="text-3xl">🎤</span>
                            </div>
                            <p className="text-sm font-medium">Waiting for audio...</p>
                            <p className="text-xs mt-1">Click "Start Session" to begin recording</p>
                        </div>
                    )}
                </div>
                
                {isLongSession && (
                    <div className="mt-3 flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 dark:bg-amber-900/20">
                        <span className="text-lg">⚡</span>
                        <p className="text-xs text-amber-700 dark:text-amber-300">
                            Long session detected. Showing recent content. Download for full transcript.
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
}