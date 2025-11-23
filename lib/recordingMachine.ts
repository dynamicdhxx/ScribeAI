import { setup, assign } from "xstate";

/**
 * Context maintained by the recording state machine
 */
export type RecordingContext = {
  sessionId: string | null;
  mode: "microphone" | "tab";
  retryCount: number;
  maxRetries: number;
  errorMessage: string | null;
  stream: MediaStream | null;
};

/**
 * All possible events that can be sent to the recording state machine
 * 
 * @see {@link XSTATE_DIAGRAM.md} for state transition diagram
 */
export type RecordingEvent =
  | { type: "START"; sessionId: string }
  | { type: "PERMISSIONS_GRANTED"; stream: MediaStream }
  | { type: "PERMISSIONS_DENIED"; error: string }
  | { type: "PAUSE" }
  | { type: "RESUME" }
  | { type: "STOP" }
  | { type: "STREAM_INTERRUPTED" }
  | { type: "RECONNECT_SUCCESS"; stream: MediaStream }
  | { type: "RECONNECT_FAILED" }
  | { type: "PROCESSING_COMPLETE" }
  | { type: "ERROR"; error: string }
  | { type: "RESET" };

/**
 * XState machine managing the recording lifecycle with auto-reconnect
 * 
 * States: idle → requestingPermissions → recording → processing → completed
 * 
 * Features:
 * - Automatic stream interruption handling
 * - Up to 3 reconnection attempts with 2s delay
 * - Error recovery with user feedback
 * - Type-safe state transitions
 * 
 * @see {@link XSTATE_DIAGRAM.md} for full state diagram and examples
 */
export const recordingMachine = setup({
  types: {
    context: {} as RecordingContext,
    events: {} as RecordingEvent,
  },
  actions: {
    setSessionId: assign({
      sessionId: ({ event }) => 
        event.type === "START" ? event.sessionId : null,
    }),
    setStream: assign({
      stream: ({ event }) =>
        event.type === "PERMISSIONS_GRANTED" || event.type === "RECONNECT_SUCCESS"
          ? event.stream
          : null,
    }),
    clearStream: assign({
      stream: null,
    }),
    incrementRetry: assign({
      retryCount: ({ context }) => context.retryCount + 1,
    }),
    resetRetry: assign({
      retryCount: 0,
    }),
    setError: assign({
      errorMessage: ({ event }) =>
        event.type === "ERROR" || event.type === "PERMISSIONS_DENIED"
          ? event.error
          : null,
    }),
    clearError: assign({
      errorMessage: null,
    }),
    reset: assign({
      sessionId: null,
      retryCount: 0,
      errorMessage: null,
      stream: null,
    }),
  },
  guards: {
    canRetry: ({ context }) => context.retryCount < context.maxRetries,
  },
}).createMachine({
  id: "recording",
  initial: "idle",
  context: {
    sessionId: null,
    mode: "microphone",
    retryCount: 0,
    maxRetries: 3,
    errorMessage: null,
    stream: null,
  },
  states: {
    idle: {
      on: {
        START: {
          target: "requestingPermissions",
          actions: ["setSessionId", "clearError"],
        },
      },
    },
    requestingPermissions: {
      on: {
        PERMISSIONS_GRANTED: {
          target: "recording",
          actions: ["setStream", "resetRetry"],
        },
        PERMISSIONS_DENIED: {
          target: "error",
          actions: "setError",
        },
      },
    },
    recording: {
      on: {
        PAUSE: "paused",
        STOP: "processing",
        STREAM_INTERRUPTED: [
          {
            target: "reconnecting",
            guard: "canRetry",
            actions: ["clearStream", "incrementRetry"],
          },
          {
            target: "error",
            actions: [
              "clearStream",
              {
                type: "setError",
                params: {
                  error: "Stream interrupted and max reconnection attempts reached",
                },
              },
            ],
          },
        ],
        ERROR: {
          target: "error",
          actions: ["clearStream", "setError"],
        },
      },
    },
    paused: {
      on: {
        RESUME: "recording",
        STOP: "processing",
      },
    },
    reconnecting: {
      on: {
        RECONNECT_SUCCESS: {
          target: "recording",
          actions: ["setStream", "resetRetry"],
        },
        RECONNECT_FAILED: [
          {
            target: "reconnecting",
            guard: "canRetry",
            actions: "incrementRetry",
          },
          {
            target: "error",
            actions: {
              type: "setError",
              params: {
                error: "Failed to reconnect after multiple attempts",
              },
            },
          },
        ],
        STOP: "processing",
      },
    },
    processing: {
      on: {
        PROCESSING_COMPLETE: "completed",
        ERROR: {
          target: "error",
          actions: "setError",
        },
      },
    },
    completed: {
      on: {
        RESET: {
          target: "idle",
          actions: "reset",
        },
      },
    },
    error: {
      on: {
        RESET: {
          target: "idle",
          actions: "reset",
        },
        START: {
          target: "requestingPermissions",
          actions: ["setSessionId", "clearError", "resetRetry"],
        },
      },
    },
  },
});

