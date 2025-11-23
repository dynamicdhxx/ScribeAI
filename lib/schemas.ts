import { z } from "zod";

// ============================================
// Socket Event Schemas (Type-safe WebSocket)
// ============================================

export const socketStartEventSchema = z.object({
  sessionId: z.string().uuid(),
  userId: z.string().min(1),
});

export const socketAudioChunkEventSchema = z.object({
  sessionId: z.string().uuid(),
  /**
   * Audio chunk can arrive as ArrayBuffer, Buffer, Uint8Array, or plain object ({ data: [] })
   * depending on Socket.io serialization + runtime.
   * Validate at runtime inside the socket handler instead of enforcing here.
   */
  chunk: z.any(),
});

export const socketSessionEventSchema = z.object({
  sessionId: z.string().uuid(),
});

// ============================================
// API Request/Response Schemas
// ============================================

export const createSessionSchema = z.object({
  userId: z.string().min(1),
  sessionId: z.string().uuid().optional(),
});

export const generateSummarySchema = z.object({
  sessionId: z.string().uuid(),
});

export const createSegmentSchema = z.object({
  sessionId: z.string().uuid(),
  content: z.string().min(1),
  startMs: z.number().int().min(0),
  endMs: z.number().int().min(0),
  speaker: z.string().optional(),
});

// ============================================
// Gemini Schemas
// ============================================

export const transcriptChunkSchema = z.object({
  content: z.string(),
  startMs: z.number().int().min(0),
  endMs: z.number().int().min(0),
  speaker: z.string().optional(),
});

export const transcriptionResultSchema = z.object({
  text: z.string(),
  confidence: z.number().min(0).max(1),
});

// ============================================
// Type Exports
// ============================================

export type SocketStartEvent = z.infer<typeof socketStartEventSchema>;
export type SocketAudioChunkEvent = z.infer<typeof socketAudioChunkEventSchema>;
export type SocketSessionEvent = z.infer<typeof socketSessionEventSchema>;
export type CreateSessionPayload = z.infer<typeof createSessionSchema>;
export type GenerateSummaryPayload = z.infer<typeof generateSummarySchema>;
export type CreateSegmentPayload = z.infer<typeof createSegmentSchema>;
export type TranscriptChunk = z.infer<typeof transcriptChunkSchema>;
export type TranscriptionResult = z.infer<typeof transcriptionResultSchema>;

// ============================================
// Validation Helper
// ============================================

/**
 * Validates data against a Zod schema with type-safe error handling
 * 
 * @template T - The expected type after validation
 * @param schema - Zod schema to validate against
 * @param data - Unknown data to validate
 * @returns Either success with typed data or failure with error message
 * 
 * @example
 * ```typescript
 * const result = validatePayload(createSessionSchema, requestBody);
 * if (!result.success) {
 *   console.error(result.error); // "userId: Required, sessionId: Invalid uuid"
 *   return;
 * }
 * const { userId, sessionId } = result.data; // Type-safe!
 * ```
 */
export function validatePayload<T>(
  schema: z.ZodSchema<T>,
  data: unknown
): { success: true; data: T } | { success: false; error: string } {
  const result = schema.safeParse(data);
  if (result.success) {
    return { success: true, data: result.data };
  }
  return {
    success: false,
    error: result.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
  };
}

