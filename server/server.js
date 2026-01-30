const express = require("express");
const http = require("http");
const socketIo = require("socket.io");
const cors = require("cors");
const connectDB = require("./config/db");
const messageRoutes = require("./routes/messages");
const roomRoutes = require("./routes/rooms");
const errorHandler = require("./middlewares/errorHandler");
const Message = require("./models/Message");
const Room = require("./models/Room");
require("dotenv").config();

// Connect to database
connectDB();

// Initialize app
const app = express();
const server = http.createServer(app);

// Socket.io setup
const io = socketIo(server, {
  cors: {
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
    methods: ["GET", "POST"],
    credentials: true,
  },
});

// Middleware
app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
    credentials: true,
  }),
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
app.use("/api/messages", messageRoutes);
app.use("/api/rooms", roomRoutes);

// Health check
app.get("/health", (req, res) => {
  res.json({ status: "OK", timestamp: new Date() });
});

// Socket.io logic
const users = {};
const userRooms = {};

io.on("connection", (socket) => {
  console.log("User connected:", socket.id);

  // User joins
  socket.on("register", async (username) => {
    users[socket.id] = username;
    userRooms[socket.id] = "general";

    // Join default room
    socket.join("general");

    // Notify others
    socket.broadcast.emit("user-joined", {
      username,
      timestamp: new Date(),
      message: `${username} joined the chat`,
    });

    // Send user list and room list
    socket.emit("init", {
      users: Object.values(users),
      currentUser: username,
      rooms: await Room.find({ isPrivate: false }),
    });

    // Send last 50 messages
    const messages = await Message.find({ room: "general" })
      .sort({ timestamp: -1 })
      .limit(50);
    socket.emit("message-history", messages.reverse());
  });

  // Message sending
  socket.on("send-message", async (data) => {
    const username = users[socket.id];
    const room = userRooms[socket.id];

    if (!username) return;

    const message = new Message({
      username,
      text: data.text,
      room: room,
      messageType: data.type || "text",
      mediaUrl: data.mediaUrl || null,
      receiver: data.receiver || null,
      isPrivate: !!data.receiver,
    });

    await message.save();

    if (data.receiver) {
      // Private message
      const receiverId = Object.keys(users).find(
        (id) => users[id] === data.receiver,
      );
      if (receiverId) {
        io.to(receiverId).emit("private-message", message);
      }
      socket.emit("private-message", message);
    } else {
      // Room message
      io.to(room).emit("new-message", message);
    }
  });

  // Room management
  socket.on("join-room", async (roomName) => {
    const username = users[socket.id];
    const oldRoom = userRooms[socket.id];

    if (oldRoom) {
      socket.leave(oldRoom);
      io.to(oldRoom).emit("room-notification", {
        message: `${username} left ${oldRoom}`,
      });
    }

    socket.join(roomName);
    userRooms[socket.id] = roomName;

    // Update room members in database
    await Room.findOneAndUpdate(
      { name: roomName },
      { $addToSet: { members: username } },
      { upsert: true, new: true },
    );

    // Send room history
    const messages = await Message.find({ room: roomName, isPrivate: false })
      .sort({ timestamp: -1 })
      .limit(50);

    socket.emit("room-history", messages.reverse());

    // Notify room
    io.to(roomName).emit("room-notification", {
      message: `${username} joined ${roomName}`,
    });
  });

  // Typing indicator
  socket.on("typing", () => {
    const username = users[socket.id];
    const room = userRooms[socket.id];

    if (username && room) {
      socket.to(room).emit("user-typing", username);
    }
  });

  // Disconnect
  socket.on("disconnect", () => {
    const username = users[socket.id];

    if (username) {
      io.emit("user-left", {
        username,
        message: `${username} left the chat`,
      });

      delete users[socket.id];
      delete userRooms[socket.id];

      io.emit("user-list-update", Object.values(users));
    }
  });
});

// Error handling
app.use(errorHandler);

// Start server
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Fortune Connect Backend running on port ${PORT}`);
  console.log(`WebSocket server ready for connections`);
});
