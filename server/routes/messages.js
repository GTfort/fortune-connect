const express = require("express");
const Message = require("../models/Message");
const router = express.Router();

// Get messages by room
router.get("/:room", async (req, res) => {
  try {
    const messages = await Message.find({
      room: req.params.room,
      isPrivate: false,
    })
      .sort({ timestamp: -1 })
      .limit(100);
    res.json(messages);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Delete message (optional feature)
router.delete("/:id", async (req, res) => {
  try {
    await Message.findByIdAndDelete(req.params.id);
    res.json({ message: "Message deleted" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
