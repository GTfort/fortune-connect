const io = require("socket.io-client");

// Connect with a different user
const socket = io("http://localhost:5000");

const testUser = "Alice_" + Math.floor(Math.random() * 1000);

socket.on("connect", () => {
  console.log(`${testUser} connected`);
  socket.emit("register", testUser);

  setTimeout(() => {
    socket.emit("send-message", {
      text: "Hello everyone from Alice!",
      type: "text",
    });
  }, 1500);
});

socket.on("new-message", (message) => {
  if (message.username !== testUser) {
    console.log(`${testUser} received: ${message.username}: ${message.text}`);
  }
});

socket.on("user-joined", (data) => {
  console.log(`${testUser} sees: ${data.message}`);
});

socket.on("disconnect", () => {
  console.log(`${testUser} disconnected`);
});
