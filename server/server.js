const express = require("express");
const http = require("http");
const socketIo = require("socket.io");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const connectDB = require("./config/db");
const {
  authenticateSocket,
  authenticateToken,
  authorize,
} = require("./utils/tokenUtils");
const authRoutes = require("./routes/auth");
const messageRoutes = require("./routes/messages");
const roomRoutes = require("./routes/rooms");
const userRoutes = require("./routes/users");
const errorHandler = require("./middlewares/errorHandler");
const User = require("./models/User");
const Message = require("./models/Message");
const Room = require("./models/Room");
require("dotenv").config();

// Connect to database
connectDB();

// Initialize app
const app = express();
const server = http.createServer(app);

// Socket.io setup with authentication
const io = socketIo(server, {
  cors: {
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
    methods: ["GET", "POST"],
    credentials: true,
  },
});

// Apply socket authentication middleware
io.use(authenticateSocket);

// Middleware
app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
    credentials: true,
  }),
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/messages", authenticateToken, messageRoutes);
app.use("/api/rooms", authenticateToken, roomRoutes);
app.use("/api/users", authenticateToken, userRoutes);

// Health check (public)
app.get("/health", (req, res) => {
  res.json({
    status: "OK",
    timestamp: new Date(),
    service: "Fortune Connect API",
    version: "1.0.0",
  });
});

// Store connected users with socket IDs
const onlineUsers = new Map(); // userId -> { socketIds, userData }

// Socket.io connection handling with authentication
io.on("connection", async (socket) => {
  console.log("🔌 User connected:", socket.user.username, socket.id);

  const userId = socket.user.userId;
  const username = socket.user.username;

  try {
    // Update user status in database
    await User.findByIdAndUpdate(userId, {
      isOnline: true,
      lastSeen: new Date(),
    });

    // Add user to online users map
    if (!onlineUsers.has(userId)) {
      onlineUsers.set(userId, {
        socketIds: new Set([socket.id]),
        user: socket.user,
      });
    } else {
      onlineUsers.get(userId).socketIds.add(socket.id);
    }

    // Join default room
    socket.join("general");
    socket.join(`user:${userId}`); // Private room for user

    // Notify others that user came online
    socket.broadcast.emit("user-online", {
      userId,
      username,
      timestamp: new Date(),
    });

    // Send user their own data and online users list
    const userData = await User.findById(userId).select(
      "-password -refreshToken",
    );
    const onlineUsersList = Array.from(onlineUsers.values()).map((u) => ({
      userId: u.user.userId,
      username: u.user.username,
      isOnline: true,
    }));

    socket.emit("connection-established", {
      user: userData,
      onlineUsers: onlineUsersList,
      timestamp: new Date(),
    });

    // Send last 50 messages from general room
    const messages = await Message.find({ room: "general", deleted: false })
      .populate("user", "username avatar")
      .sort({ timestamp: -1 })
      .limit(50);

    socket.emit("message-history", messages.reverse());

    // Message sending
    socket.on("send-message", async (data) => {
      try {
        const message = new Message({
          user: userId,
          username: username,
          text: data.text,
          room: data.room || "general",
          messageType: data.type || "text",
          mediaUrl: data.mediaUrl || null,
          receiver: data.receiver || null,
          isPrivate: !!data.receiver,
          readBy: [{ user: userId }], // Sender has read the message
        });

        await message.save();

        const populatedMessage = await Message.findById(message._id)
          .populate("user", "username avatar")
          .populate("receiver", "username avatar");

        if (data.receiver) {
          // Private message
          const receiverOnline = onlineUsers.get(data.receiver);
          if (receiverOnline) {
            // Send to all receiver's sockets
            receiverOnline.socketIds.forEach((socketId) => {
              io.to(socketId).emit("private-message", populatedMessage);
            });
          }
          // Also send to sender
          socket.emit("private-message-sent", populatedMessage);
        } else {
          // Room message
          io.to(data.room || "general").emit("new-message", populatedMessage);
        }
      } catch (error) {
        console.error("Error sending message:", error);
        socket.emit("error", { message: "Failed to send message" });
      }
    });

    // Room management
    socket.on("join-room", async (roomName) => {
      const oldRoom = Array.from(socket.rooms).find((room) =>
        room.startsWith("room:"),
      );

      if (oldRoom) {
        socket.leave(oldRoom);
        io.to(oldRoom).emit("room-notification", {
          type: "user-left",
          username,
          room: oldRoom.replace("room:", ""),
          timestamp: new Date(),
        });
      }

      const roomId = `room:${roomName}`;
      socket.join(roomId);

      // Update room members in database
      await Room.findOneAndUpdate(
        { name: roomName },
        { $addToSet: { members: userId } },
        { upsert: true, new: true },
      );

      // Send room history
      const roomMessages = await Message.find({
        room: roomName,
        isPrivate: false,
        deleted: false,
      })
        .populate("user", "username avatar")
        .sort({ timestamp: -1 })
        .limit(50);

      socket.emit("room-joined", {
        room: roomName,
        messages: roomMessages.reverse(),
        timestamp: new Date(),
      });

      // Notify room
      io.to(roomId).emit("room-notification", {
        type: "user-joined",
        username,
        room: roomName,
        timestamp: new Date(),
      });
    });

    // Typing indicator
    socket.on("typing-start", (data) => {
      const { room, receiver } = data;

      if (receiver) {
        // Private typing indicator
        const receiverOnline = onlineUsers.get(receiver);
        if (receiverOnline) {
          receiverOnline.socketIds.forEach((socketId) => {
            io.to(socketId).emit("user-typing", {
              userId,
              username,
              isTyping: true,
              isPrivate: true,
            });
          });
        }
      } else if (room) {
        // Room typing indicator
        socket.to(`room:${room}`).emit("user-typing", {
          userId,
          username,
          isTyping: true,
          room,
        });
      }
    });

    socket.on("typing-stop", (data) => {
      const { room, receiver } = data;

      if (receiver) {
        const receiverOnline = onlineUsers.get(receiver);
        if (receiverOnline) {
          receiverOnline.socketIds.forEach((socketId) => {
            io.to(socketId).emit("user-typing", {
              userId,
              username,
              isTyping: false,
              isPrivate: true,
            });
          });
        }
      } else if (room) {
        socket.to(`room:${room}`).emit("user-typing", {
          userId,
          username,
          isTyping: false,
          room,
        });
      }
    });

    // Message read receipt
    socket.on("message-read", async (messageId) => {
      try {
        const message = await Message.findById(messageId);
        if (
          message &&
          message.receiver &&
          message.receiver.toString() === userId
        ) {
          message.readBy.push({ user: userId });
          await message.save();

          // Notify sender if online
          const senderOnline = onlineUsers.get(message.user);
          if (senderOnline) {
            senderOnline.socketIds.forEach((socketId) => {
              io.to(socketId).emit("message-read-receipt", {
                messageId,
                readBy: userId,
                timestamp: new Date(),
              });
            });
          }
        }
      } catch (error) {
        console.error("Error marking message as read:", error);
      }
    });

    // Disconnect
    socket.on("disconnect", async () => {
      console.log("🔌 User disconnected:", username, socket.id);

      const userData = onlineUsers.get(userId);
      if (userData) {
        userData.socketIds.delete(socket.id);

        // If user has no more sockets, mark as offline
        if (userData.socketIds.size === 0) {
          onlineUsers.delete(userId);

          // Update user status in database
          await User.findByIdAndUpdate(userId, {
            isOnline: false,
            lastSeen: new Date(),
          });

          // Notify others
          io.emit("user-offline", {
            userId,
            username,
            timestamp: new Date(),
          });
        }
      }

      // Update online users list for everyone
      const onlineUsersList = Array.from(onlineUsers.values()).map((u) => ({
        userId: u.user.userId,
        username: u.user.username,
        isOnline: true,
      }));

      io.emit("online-users-update", onlineUsersList);
    });
  } catch (error) {
    console.error("Socket connection error:", error);
    socket.emit("error", { message: "Connection error" });
    socket.disconnect();
  }
});

// Protected test endpoint
app.get("/api/protected", authenticateToken, (req, res) => {
  res.json({
    message: "This is a protected route",
    user: req.user,
    timestamp: new Date(),
  });
});

// Admin-only endpoint
app.get(
  "/api/admin",
  authenticateToken,
  authorize("admin", "moderator"),
  (req, res) => {
    res.json({
      message: "Welcome admin!",
      user: req.user,
      timestamp: new Date(),
    });
  },
);

// Error handling
app.use(errorHandler);

// Start server
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`🚀 Fortune Connect Backend running on port ${PORT}`);
  console.log(`🔐 Authentication: JWT Enabled`);
  console.log(`🔗 WebSocket: Socket.io with Auth`);
  console.log(`🗄️  Database: MongoDB Connected`);
});
