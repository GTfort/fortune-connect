const mongoose = require("mongoose");

const MessageSchema = new mongoose.Schema({
  username: {
    type: String,
    required: true,
    trim: true,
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
    type: String,
    default: null,
  },
  messageType: {
    type: String,
    enum: ["text", "image", "video", "link"],
    default: "text",
  },
  mediaUrl: {
    type: String,
    default: null,
  },
  timestamp: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model("Message", MessageSchema);
