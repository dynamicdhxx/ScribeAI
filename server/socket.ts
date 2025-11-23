import "dotenv/config";
import { createServer } from "http";
import { Server } from "socket.io";
import { registerRecordingHandlers } from "./sockets/recording";

const httpServer = createServer();
const io = new Server(httpServer, {
  cors: {
    origin: "*",
  },
});

// Register modular socket handlers
io.on("connection", (socket) => {
  console.log(`🔌 Client connected: ${socket.id}`);
  
  // Register all recording-related handlers
  registerRecordingHandlers(socket);

  socket.on("disconnect", () => {
    console.log(`🔌 Client disconnected: ${socket.id}`);
  });
});

const port = process.env.SOCKET_PORT ? Number(process.env.SOCKET_PORT) : 4001;
httpServer.listen(port, () => {
  console.log(`🚀 Socket server running on :${port}`);
});