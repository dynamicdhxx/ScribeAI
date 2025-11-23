"use client";

import { useMemo, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SessionControls } from "../../components/SessionControls";
import { TranscriptPanel } from "../../components/TranscriptPanel";
import { SessionHistory } from "../../components/SessionHistory";
import { Button } from "../../components/ui/Button";
import { ThemeToggle } from "../../components/ThemeToggle";
import { CHUNK_INTERVAL_SECONDS } from "../../lib/constants";

export default function SessionsPage() {
  const queryClient = useMemo(() => new QueryClient(), []);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [state, setState] = useState("idle");
  const [transcript, setTranscript] = useState("");

  return (
    <QueryClientProvider client={queryClient}>
      <div className="min-h-screen relative overflow-hidden">
        {/* Light mode gradient background */}
        <div className="absolute inset-0 bg-gradient-to-br from-blue-50 via-purple-50 to-pink-50 dark:hidden"></div>
        
        {/* Dark mode gradient background */}
        <div className="hidden dark:block absolute inset-0 bg-gradient-to-br from-gray-950 via-purple-950 to-blue-950"></div>
        
        {/* Animated gradient orbs - Light mode */}
        <div className="absolute inset-0 dark:hidden">
          <div className="absolute top-0 left-0 w-96 h-96 bg-gradient-to-br from-primary-300/40 to-purple-300/40 rounded-full blur-3xl animate-pulse" style={{ animationDuration: '4s' }}></div>
          <div className="absolute bottom-0 right-0 w-[32rem] h-[32rem] bg-gradient-to-br from-purple-300/30 to-pink-300/30 rounded-full blur-3xl animate-pulse" style={{ animationDuration: '6s', animationDelay: '1s' }}></div>
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[40rem] h-[40rem] bg-gradient-to-br from-blue-200/20 to-primary-200/20 rounded-full blur-3xl animate-pulse" style={{ animationDuration: '5s', animationDelay: '2s' }}></div>
        </div>
        
        {/* Animated gradient orbs - Dark mode */}
        <div className="hidden dark:block absolute inset-0">
          <div className="absolute top-0 right-0 w-[35rem] h-[35rem] bg-gradient-to-br from-primary-600/20 to-purple-600/20 rounded-full blur-3xl animate-pulse" style={{ animationDuration: '5s' }}></div>
          <div className="absolute bottom-0 left-0 w-96 h-96 bg-gradient-to-br from-purple-600/15 to-pink-600/15 rounded-full blur-3xl animate-pulse" style={{ animationDuration: '7s', animationDelay: '1.5s' }}></div>
          <div className="absolute top-1/3 left-1/4 w-[30rem] h-[30rem] bg-gradient-to-br from-blue-600/10 to-primary-600/10 rounded-full blur-3xl animate-pulse" style={{ animationDuration: '6s', animationDelay: '0.5s' }}></div>
        </div>
        <main className="relative z-10 mx-auto flex max-w-7xl flex-col gap-6 p-6 pt-12">
          {/* Hero Header */}
          <header className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-primary-600 to-purple-600 p-8 text-white shadow-xl">
            <div className="absolute inset-0 bg-grid-white/10 [mask-image:radial-gradient(ellipse_at_center,transparent_20%,black)]"></div>
            <div className="relative z-10 flex items-center justify-between">
              <div>
                <h1 className="text-4xl font-extrabold tracking-tight mb-2 mt-4">ScribeAI</h1>
                <p className="text-lg text-white/80 max-w-2xl">
                  AI-Powered Audio Scribing and Meeting Transcription App
                </p>
              </div>
              <ThemeToggle />
            </div>
          </header>

          {/* Main Content Grid */}
          <div className="grid gap-6 md:grid-cols-3">
            {/* Left Column - Recording Controls & Transcript */}
            <div className="md:col-span-2 space-y-6">
              <SessionControls 
                sessionId={sessionId} 
                onSessionId={setSessionId} 
                onState={setState} 
                onTranscript={(text, options) => 
                  setTranscript((prev) => {
                    if (options?.replace) {
                      return text;
                    }
                    if (!prev) return text;
                    if (!text) return prev;
                    return `${prev}\n${text}`;
                  })
                } 
              />
              <TranscriptPanel transcript={transcript} />
              
              {/* Credits Section */}
              <div className="group relative overflow-hidden rounded-xl border border-gray-200 bg-gradient-to-br from-white to-gray-50 p-6 shadow-lg transition-all hover:shadow-xl dark:border-gray-800 dark:from-gray-900 dark:to-gray-900/50">
                <div className="absolute inset-0 bg-gradient-to-br from-primary-500/5 to-purple-500/5 opacity-0 transition-opacity group-hover:opacity-100"></div>
                <div className="relative z-10 text-center">
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    Made for <span className="font-semibold text-primary-600 dark:text-primary-400">Attack Capital</span> by <span className="font-semibold text-gray-900 dark:text-white">Dhruv Bharuka</span>
                  </p>
                </div>
              </div>
            </div>

            {/* Right Column - Metadata & History */}
            <div className="space-y-6">
              {/* Session Metadata Card */}
              <div className="group relative overflow-hidden rounded-xl border border-gray-200 bg-white p-6 shadow-lg transition-all hover:shadow-xl dark:border-gray-800 dark:bg-gray-900">
                <div className="absolute inset-0 bg-gradient-to-br from-primary-500/5 to-purple-500/5 opacity-0 transition-opacity group-hover:opacity-100"></div>
                <div className="relative z-10">
                  <div className="flex items-center gap-2 mb-4">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-100 dark:bg-primary-900/30">
                      <span className="text-lg">📊</span>
                    </div>
                    <p className="text-sm font-bold text-gray-900 dark:text-white">Session Metadata</p>
                  </div>
                  <ul className="space-y-3 text-sm">
                    <li className="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2 dark:bg-gray-800/50">
                      <span className="text-gray-600 dark:text-gray-400">State</span>
                      <span className={`font-semibold px-2 py-1 rounded-full text-xs uppercase ${
                        state === "recording" 
                          ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300 animate-pulse" 
                          : state === "completed"
                          ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300"
                          : "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300"
                      }`}>
                        {state === "recording" && "🔴 "}
                        {state}
                      </span>
                    </li>
                    <li className="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2 dark:bg-gray-800/50">
                      <span className="text-gray-600 dark:text-gray-400">Session ID</span>
                      <span className="font-mono text-xs text-gray-900 dark:text-gray-100 truncate max-w-[120px]">
                        {sessionId ?? "n/a"}
                      </span>
                    </li>
                    <li className="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2 dark:bg-gray-800/50">
                      <span className="text-gray-600 dark:text-gray-400">Chunk Interval</span>
                      <span className="font-semibold text-primary-600 dark:text-primary-400">≈{CHUNK_INTERVAL_SECONDS}s</span>
                    </li>
                  </ul>
                </div>
              </div>

              {/* Session History */}
              <SessionHistory />
            </div>
          </div>
        </main>
      </div>
    </QueryClientProvider>
  );
}

