const mongoose = require("mongoose");

const MessageSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  username: {
    type: String,
    required: true,
  },
  text: {
    type: String,
    required: true,
    trim: true,
  },
  room: {
    type: String,
    default: "general",
  },
  isPrivate: {
    type: Boolean,
    default: false,
  },
  receiver: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null,
  },
  messageType: {
    type: String,
    enum: ["text", "image", "video", "link", "emoji"],
    default: "text",
  },
  mediaUrl: {
    type: String,
    default: null,
  },
  readBy: [
    {
      user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
      readAt: {
        type: Date,
        default: Date.now,
      },
    },
  ],
  edited: {
    type: Boolean,
    default: false,
  },
  deleted: {
    type: Boolean,
    default: false,
  },
  timestamp: {
    type: Date,
    default: Date.now,
  },
});

// Indexes for better query performance
MessageSchema.index({ room: 1, timestamp: -1 });
MessageSchema.index({ isPrivate: 1, user: 1, receiver: 1 });
MessageSchema.index({ timestamp: -1 });

module.exports = mongoose.model("Message", MessageSchema);
