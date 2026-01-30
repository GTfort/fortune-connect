// Get all public rooms
app.get("/api/rooms", async (req, res) => {
  try {
    const rooms = await Room.find({ isPrivate: false });
    res.json(rooms);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Create new room
app.post("/api/rooms", async (req, res) => {
  try {
    const { name, description, creator } = req.body;

    const room = new Room({
      name,
      description,
      creator,
      members: [{ username: creator }],
    });

    await room.save();
    res.status(201).json(room);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// Join room
app.post("/api/rooms/:roomId/join", async (req, res) => {
  try {
    const { username } = req.body;
    const room = await Room.findById(req.params.roomId);

    if (!room) {
      return res.status(404).json({ error: "Room not found" });
    }

    // Check if user is already a member
    const isMember = room.members.some(
      (member) => member.username === username,
    );
    if (!isMember) {
      room.members.push({ username });
      await room.save();
    }

    res.json(room);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});
