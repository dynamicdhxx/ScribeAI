import { Socket } from "socket.io";
import { transcribeChunk, summarizeTranscript } from "../../lib/gemini";
import { prisma } from "../../lib/prisma";
import {
  socketStartEventSchema,
  socketAudioChunkEventSchema,
  socketSessionEventSchema,
  validatePayload,
} from "../../lib/schemas";
import { convertWebmToWav } from "../../lib/audio";

type RecordingState = "idle" | "recording" | "paused" | "processing" | "completed" | "error";

type SessionContext = {
  transcript: string[];
  state: RecordingState;
  chunkCount: number;
  lastFlushTime: number;
  processingChain: Promise<void>;
};

const sessions = new Map<string, SessionContext>();

// Long-session optimizations
const FLUSH_INTERVAL = 100;    // Flush every 100 chunks (~50 minutes at 30s/chunk)
const FLUSH_TIME_MS = 300000;  // Or flush every 5 minutes (whichever comes first)

function normalizeChunk(chunk: unknown): Buffer {
  if (!chunk) {
    throw new Error("Chunk payload missing");
  }

  if (chunk instanceof ArrayBuffer) {
    return Buffer.from(chunk);
  }

  if (ArrayBuffer.isView(chunk)) {
    const view = chunk as ArrayBufferView;
    return Buffer.from(view.buffer, view.byteOffset, view.byteLength);
  }

  if (Buffer.isBuffer(chunk)) {
    return chunk;
  }

  if (typeof chunk === "object" && "data" in (chunk as any) && Array.isArray((chunk as any).data)) {
    return Buffer.from((chunk as any).data);
  }

  throw new Error(`Unsupported chunk type: ${typeof chunk}`);
}

/**
 * Flushes accumulated transcript chunks to database and clears memory
 * Prevents memory exhaustion during long sessions (1+ hours)
 * 
 * @param sessionId - Session to flush
 * @remarks Called automatically every 100 chunks or 5 minutes
 */
async function flushTranscriptToDatabase(sessionId: string) {
  const ctx = sessions.get(sessionId);
  if (!ctx || ctx.transcript.length === 0) return;

  const transcriptText = ctx.transcript.join("\n");
  
  console.log(`💾 Flushing ${ctx.transcript.length} chunks (${transcriptText.length} chars) for session ${sessionId}`);

  try {
    // Append to existing transcript in database
    const session = await prisma.session.findUnique({ where: { id: sessionId } });
    const existingTranscript = session?.transcript || "";
    
    await prisma.session.update({
      where: { id: sessionId },
      data: {
        transcript: existingTranscript + (existingTranscript ? "\n" : "") + transcriptText,
      },
    });

    // Clear memory
    ctx.transcript = [];
    ctx.lastFlushTime = Date.now();
    
    console.log(`✅ Flushed successfully, memory cleared for session ${sessionId}`);
  } catch (error) {
    console.error(`❌ Flush failed for session ${sessionId}:`, error);
    // Keep transcript in memory on failure (will retry)
  }
}

/**
 * Registers all recording-related socket event handlers
 * 
 * Handles the complete recording lifecycle:
 * - start: Initialize a new recording session
 * - audio-chunk: Process incoming audio data and transcribe
 * - pause/resume: Control recording state
 * - stop: Finalize session and generate summary
 * 
 * All handlers use Zod validation for type-safe payload handling
 * 
 * @param socket - Socket.io socket instance for the connected client
 * 
 * @example
 * ```typescript
 * io.on("connection", (socket) => {
 *   registerRecordingHandlers(socket);
 * });
 * ```
 */
export function registerRecordingHandlers(socket: Socket) {
  async function waitForAllChunks(ctx: SessionContext) {
    while (true) {
      const activeChain = ctx.processingChain;
      await activeChain;
      if (activeChain === ctx.processingChain) {
        break;
      }
    }
  }

  // ============================================
  // DISCONNECT: Cleanup and flush on disconnect
  // ============================================
  socket.on("disconnect", async () => {
    console.log(`🔌 Client ${socket.id} disconnected`);
    
    // Flush any sessions that have pending transcripts
    for (const [sessionId, ctx] of sessions.entries()) {
      if (ctx.transcript.length > 0) {
        console.log(`💾 Flushing session ${sessionId} on disconnect (${ctx.transcript.length} chunks)`);
        await flushTranscriptToDatabase(sessionId);
      }
    }
  });

  // ============================================
  // START: Initialize recording session
  // ============================================
  socket.on("start", async (data: unknown) => {
    const validation = validatePayload(socketStartEventSchema, data);
    
    if (!validation.success) {
      console.error("❌ Invalid start payload:", validation.error);
      socket.emit("error", { message: validation.error });
      return;
    }

    const { sessionId, userId } = validation.data;
    console.log(`▶️ Starting session ${sessionId} for user ${userId}`);

    try {
      sessions.set(sessionId, { 
        transcript: [], 
        state: "recording",
        chunkCount: 0,
        lastFlushTime: Date.now(),
        processingChain: Promise.resolve(),
      });
      
      await prisma.session.upsert({
        where: { id: sessionId },
        create: { id: sessionId, userId, status: "recording" },
        update: { status: "recording" },
      });

      socket.join(sessionId);
      socket.to(sessionId).emit("state", "recording");
      console.log(`✅ Session ${sessionId} started`);
    } catch (error) {
      console.error(`❌ Error starting session ${sessionId}:`, error);
      socket.emit("error", { message: "Failed to start session" });
    }
  });

  // ============================================
  // AUDIO-CHUNK: Process incoming audio data
  // ============================================
  socket.on("audio-chunk", async (data: unknown) => {
    const validation = validatePayload(socketAudioChunkEventSchema, data);
    
    if (!validation.success) {
      console.error("❌ Invalid audio-chunk payload:", validation.error);
      return;
    }

    const { sessionId, chunk } = validation.data;
    const ctx = sessions.get(sessionId);
    
    if (!ctx) {
      console.warn(`⚠️ Session ${sessionId} not found for audio-chunk`);
      return;
    }

    const processChunk = async () => {
      try {
        const buffer = normalizeChunk(chunk);
        const wavBuffer = await convertWebmToWav(buffer);
        ctx.chunkCount++;
        console.log(`🎤 Processing chunk #${ctx.chunkCount} for session ${sessionId} (webm ${buffer.length} bytes → wav ${wavBuffer.length} bytes)`);
        
        const result = await transcribeChunk(wavBuffer, "audio/wav");
        
        if (!result.text || result.text.trim().length === 0) {
          console.warn(`⚠️ Empty transcription result for chunk #${ctx.chunkCount}`);
        } else {
          ctx.transcript.push(result.text);
          const preview = result.text.replace(/\s+/g, " ").slice(0, 80);
          console.log(`📝 Transcript snippet (#${ctx.chunkCount}): ${preview}${preview.length === 80 ? "..." : ""}`);
        }
        
        // Periodic flush: every N chunks OR every N minutes (whichever comes first)
        const timeSinceFlush = Date.now() - ctx.lastFlushTime;
        const shouldFlush = ctx.chunkCount % FLUSH_INTERVAL === 0 || timeSinceFlush >= FLUSH_TIME_MS;
        
        if (shouldFlush && ctx.transcript.length > 0) {
          console.log(`⏰ Flush triggered: ${ctx.chunkCount} chunks or ${Math.round(timeSinceFlush / 1000)}s elapsed`);
          await flushTranscriptToDatabase(sessionId);
        }
        
        const payload = {
          text: result.text,
          confidence: result.confidence,
        };

        // Emit to current socket (recording user)
        socket.emit("transcript", payload);
        // Emit to other listeners connected to same session
        socket.to(sessionId).emit("transcript", payload);
        
        console.log(`✅ Chunk #${ctx.chunkCount} transcribed for session ${sessionId}`);
      } catch (error) {
        console.error(`❌ Transcription error for session ${sessionId}:`, error);
        socket.to(sessionId).emit("state", "error");
      }
    };

    ctx.processingChain = ctx.processingChain.then(processChunk);
  });

  // ============================================
  // PAUSE: Pause recording
  // ============================================
  socket.on("pause", (data: unknown) => {
    const validation = validatePayload(socketSessionEventSchema, data);
    
    if (!validation.success) {
      console.error("❌ Invalid pause payload:", validation.error);
      return;
    }

    const { sessionId } = validation.data;
    const ctx = sessions.get(sessionId);
    
    if (!ctx) {
      console.warn(`⚠️ Session ${sessionId} not found for pause`);
      return;
    }

    ctx.state = "paused";
    socket.to(sessionId).emit("state", "paused");
    console.log(`⏸️ Session ${sessionId} paused`);
  });

  // ============================================
  // RESUME: Resume recording
  // ============================================
  socket.on("resume", (data: unknown) => {
    const validation = validatePayload(socketSessionEventSchema, data);
    
    if (!validation.success) {
      console.error("❌ Invalid resume payload:", validation.error);
      return;
    }

    const { sessionId } = validation.data;
    const ctx = sessions.get(sessionId);
    
    if (!ctx) {
      console.warn(`⚠️ Session ${sessionId} not found for resume`);
      return;
    }

    ctx.state = "recording";
    socket.to(sessionId).emit("state", "recording");
    console.log(`▶️ Session ${sessionId} resumed`);
  });

  // ============================================
  // STOP: Finalize and generate summary
  // ============================================
  socket.on("stop", async (data: unknown) => {
    const validation = validatePayload(socketSessionEventSchema, data);
    
    if (!validation.success) {
      console.error("❌ Invalid stop payload:", validation.error);
      return;
    }

    const { sessionId } = validation.data;
    const ctx = sessions.get(sessionId);
    
    if (!ctx) {
      console.warn(`⚠️ Session ${sessionId} not found for stop`);
      return;
    }

    try {
      ctx.state = "processing";
      socket.to(sessionId).emit("state", "processing");

      console.log("⏳ Waiting for pending chunks to finish before summarization...");
      await waitForAllChunks(ctx);

      // Final flush before summarization
      console.log(`📋 In-memory transcript before flush: ${ctx.transcript.length} chunks`);
      if (ctx.transcript.length > 0) {
        await flushTranscriptToDatabase(sessionId);
      }
      
      // Get full transcript from database (includes all flushed chunks)
      const session = await prisma.session.findUnique({ where: { id: sessionId } });
      const fullTranscript = session?.transcript || "";
      
      console.log(`🔄 Generating summary for session ${sessionId}...`);
      console.log(`📊 Total chunks processed: ${ctx.chunkCount}, Full transcript from DB: ${fullTranscript.length} chars`);

      let summary = "No summary available.";
      try {
        summary = await summarizeTranscript(fullTranscript);
        console.log(`✅ Summary generated successfully for ${sessionId}`);
      } catch (summaryError) {
        console.error(`❌ Summary generation failed for ${sessionId}:`, summaryError);
        summary = `[Summary generation failed. Transcript length: ${fullTranscript.length} chars]`;
      }

      await prisma.session.update({
        where: { id: sessionId },
        data: {
          status: "completed",
          summary,
        },
      });

      const completionPayload = { transcript: fullTranscript, summary };
      socket.emit("completed", completionPayload);
      socket.to(sessionId).emit("completed", completionPayload);
      console.log(`✅ Session ${sessionId} completed successfully (${ctx.chunkCount} total chunks)`);
    } catch (error) {
      console.error(`❌ Error stopping session ${sessionId}:`, error);
      ctx.state = "error";
      socket.to(sessionId).emit("state", "error");
    } finally {
      sessions.delete(sessionId);
    }
  });
}

