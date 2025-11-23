"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

async function fetchSessions() {
    const res = await fetch("/api/sessions");
    const data = await res.json();
    return data.sessions as { id: string; status: string; summary?: string; createdAt: string }[];
}

async function deleteSession(sessionId: string) {
    const res = await fetch(`/api/sessions?id=${sessionId}`, {
        method: "DELETE"
    });
    if (!res.ok) {
        throw new Error("Failed to delete session");
    }
    return res.json();
}

export function SessionHistory() {
    const { data } = useQuery({ queryKey: ["sessions"], queryFn: fetchSessions, refetchInterval: 10_000 });
    const queryClient = useQueryClient();
    const [deletingId, setDeletingId] = useState<string | null>(null);

    const handleDelete = async (sessionId: string) => {
        if (!confirm("Are you sure you want to delete this session? This action cannot be undone.")) {
            return;
        }

        setDeletingId(sessionId);
        try {
            await deleteSession(sessionId);
            // Refetch sessions after deletion
            queryClient.invalidateQueries({ queryKey: ["sessions"] });
        } catch (error) {
            console.error("Error deleting session:", error);
            alert("Failed to delete session. Please try again.");
        } finally {
            setDeletingId(null);
        }
    };

    return (
        <div className="group relative overflow-hidden rounded-xl border border-gray-200 bg-white p-6 shadow-lg transition-all hover:shadow-xl dark:border-gray-800 dark:bg-gray-900">
            <div className="absolute inset-0 bg-gradient-to-br from-green-500/5 to-blue-500/5 opacity-0 transition-opacity group-hover:opacity-100"></div>
            
            <div className="relative z-10">
                <div className="flex items-center gap-2 mb-4">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-green-100 dark:bg-green-900/30">
                        <span className="text-lg">📜</span>
                    </div>
                    <div>
                        <p className="text-sm font-bold text-gray-900 dark:text-white">Session History</p>
                        <p className="text-xs text-gray-500 dark:text-gray-400">Recent recordings</p>
                    </div>
                </div>
                
                <ul className="space-y-3 max-h-96 overflow-y-auto" style={{ scrollbarWidth: 'thin' }}>
                    {data?.slice(0, 10).map((session) => (
                        <li 
                            key={session.id} 
                            className="group/item relative overflow-hidden rounded-lg border border-gray-200 bg-gradient-to-br from-gray-50 to-white p-3 shadow-sm transition-all hover:shadow-md hover:border-primary-300 dark:border-gray-700 dark:from-gray-800 dark:to-gray-800/50 dark:hover:border-primary-700"
                        >
                            <div className="absolute inset-0 bg-gradient-to-r from-primary-500/0 via-primary-500/5 to-purple-500/0 opacity-0 transition-opacity group-hover/item:opacity-100"></div>
                            
                            <div className="relative z-10">
                                <div className="flex items-center justify-between mb-2">
                                    <span className="text-[10px] font-medium text-gray-500 dark:text-gray-400">
                                        🕒 {new Date(session.createdAt).toLocaleString()}
                                    </span>
                                    <div className="flex items-center gap-2">
                                        <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                                            session.status === "completed"
                                                ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300"
                                                : session.status === "recording"
                                                ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300 animate-pulse"
                                                : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400"
                                        }`}>
                                            {session.status === "completed" && "✓ "}
                                            {session.status === "recording" && "● "}
                                            {session.status}
                                        </span>
                                        <button
                                            onClick={() => handleDelete(session.id)}
                                            disabled={deletingId === session.id}
                                            className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-900/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                            title="Delete session"
                                        >
                                            {deletingId === session.id ? (
                                                <span className="text-xs">⏳</span>
                                            ) : (
                                                <span className="text-xs text-red-600 dark:text-red-400">🗑️</span>
                                            )}
                                        </button>
                                    </div>
                                </div>
                                {session.summary && (
                                    <p className="text-xs leading-relaxed text-gray-700 dark:text-gray-300 line-clamp-2">
                                        {session.summary}
                                    </p>
                                )}
                            </div>
                        </li>
                    )) || (
                        <li className="flex flex-col items-center justify-center py-8 text-gray-400">
                            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800">
                                <span className="text-2xl">📭</span>
                            </div>
                            <p className="text-sm font-medium">No sessions yet</p>
                            <p className="text-xs mt-1">Start recording to see history</p>
                        </li>
                    )}
                </ul>
            </div>
        </div>
    );
}