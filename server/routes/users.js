const express = require("express");
const User = require("../models/User");
const { authenticateToken, authorize } = require("../utils/tokenUtils");
const router = express.Router();

// Get all users (admin only)
router.get(
  "/",
  authenticateToken,
  authorize("admin", "moderator"),
  async (req, res) => {
    try {
      const users = await User.find().select("-password -refreshToken");
      res.json(users);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },
);

// Get user by ID
router.get("/:id", authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select(
      "-password -refreshToken",
    );

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    // Users can only view their own profile unless admin
    if (req.user.userId !== user._id.toString() && req.user.role !== "admin") {
      return res.status(403).json({ error: "Access denied" });
    }

    res.json(user);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Update user profile
router.put("/:id", authenticateToken, async (req, res) => {
  try {
    const { username, avatar } = req.body;

    // Users can only update their own profile
    if (req.user.userId !== req.params.id && req.user.role !== "admin") {
      return res.status(403).json({ error: "Access denied" });
    }

    // Check if username is taken
    if (username) {
      const existingUser = await User.findOne({
        username,
        _id: { $ne: req.params.id },
      });

      if (existingUser) {
        return res.status(400).json({ error: "Username already taken" });
      }
    }

    const updateData = {};
    if (username) updateData.username = username;
    if (avatar) updateData.avatar = avatar;

    const user = await User.findByIdAndUpdate(req.params.id, updateData, {
      new: true,
      runValidators: true,
    }).select("-password -refreshToken");

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    res.json({
      message: "Profile updated successfully",
      user,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get online users
router.get("/online/all", authenticateToken, async (req, res) => {
  try {
    const onlineUsers = await User.find({
      isOnline: true,
      _id: { $ne: req.user.userId }, // Exclude current user
    }).select("username avatar role isOnline lastSeen");

    res.json(onlineUsers);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Search users by username
router.get("/search/:username", authenticateToken, async (req, res) => {
  try {
    const users = await User.find({
      username: { $regex: req.params.username, $options: "i" },
      _id: { $ne: req.user.userId },
    })
      .select("username avatar isOnline lastSeen")
      .limit(10);

    res.json(users);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get user statistics (admin only)
router.get(
  "/stats/admin",
  authenticateToken,
  authorize("admin"),
  async (req, res) => {
    try {
      const totalUsers = await User.countDocuments();
      const onlineUsers = await User.countDocuments({ isOnline: true });
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const newUsersToday = await User.countDocuments({
        createdAt: { $gte: today },
      });

      res.json({
        totalUsers,
        onlineUsers,
        newUsersToday,
        timestamp: new Date(),
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },
);

module.exports = router;
