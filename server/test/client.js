const io = require("socket.io-client");

console.log("Starting stress test with 10 users...");

const users = [];

for (let i = 0; i < 10; i++) {
  setTimeout(() => {
    const username = `StressUser_${i}`;
    const socket = io("http://localhost:5000");

    socket.on("connect", () => {
      socket.emit("register", username);
      users.push({ socket, username });
      console.log(`${username} connected`);

      // Send random messages
      setInterval(
        () => {
          if (Math.random() > 0.7) {
            socket.emit("send-message", {
              text: `Random message from ${username} at ${Date.now()}`,
              type: "text",
            });
          }
        },
        3000 + Math.random() * 7000,
      );
    });
  }, i * 500);
}

// Keep running for 60 seconds
setTimeout(() => {
  console.log("Test complete. Disconnecting all users...");
  users.forEach((user) => user.socket.disconnect());
  process.exit();
}, 60000);
