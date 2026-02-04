const axios = require("axios");
const io = require("socket.io-client");

const API_URL = "http://localhost:5000/api";
let accessToken = "";
let refreshToken = "";
let userId = "";
let cookieJar = "";

// Test user credentials
const testUser = {
  username: `testuser_${Date.now()}`,
  email: `test_${Date.now()}@example.com`,
  password: "password123",
};

async function testAuthentication() {
  console.log("🔐 Testing Fortune Connect Authentication\n");

  try {
    // 1. Test registration
    console.log("1️⃣ Testing Registration...");
    const registerResponse = await axios.post(
      `${API_URL}/auth/register`,
      testUser,
    );
    console.log("✅ Registration successful");
    console.log("   User:", registerResponse.data.user.username);
    console.log(
      "   Access Token:",
      registerResponse.data.accessToken.substring(0, 20) + "...",
    );

    accessToken = registerResponse.data.accessToken;
    userId = registerResponse.data.user._id;

    // 2. Test login with same credentials
    console.log("\n2️⃣ Testing Login...");
    const loginResponse = await axios.post(`${API_URL}/auth/login`, {
      email: testUser.email,
      password: testUser.password,
    });

    cookieJar = loginResponse.headers["set-cookie"];
    console.log("✅ Login successful");
    accessToken = loginResponse.data.accessToken;

    // 3. Test protected route
    console.log("\n3️⃣ Testing Protected Route...");
    const protectedResponse = await axios.get(`${API_URL}/protected`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    console.log("✅ Protected route accessible");
    console.log("   User in token:", protectedResponse.data.user.username);

    // 4. Test refresh token
    console.log("\n4️⃣ Testing Token Refresh...");
    // Get refresh token from cookies or response
    const refreshResponse = await axios.post(
      `${API_URL}/auth/refresh`,
      {},
      {
        withCredentials: true, // Important for cookies
        headers: {
          Cookie: cookieJar ? cookieJar.join("; ") : "",
        },
      },
    );
    console.log("✅ Token refresh successful");
    accessToken = refreshResponse.data.accessToken;

    // 5. Test WebSocket connection with authentication
    console.log("\n5️⃣ Testing WebSocket Authentication...");

    const socket = io("http://localhost:5000", {
      auth: {
        token: accessToken,
      },
    });

    await new Promise((resolve, reject) => {
      socket.on("connect", () => {
        console.log("✅ WebSocket connected with authentication");
        resolve();
      });

      socket.on("connect_error", (error) => {
        console.log("❌ WebSocket connection failed:", error.message);
        reject(error);
      });

      socket.on("connection-established", (data) => {
        console.log("✅ WebSocket authentication confirmed");
        console.log("   User:", data.user.username);
        console.log("   Online users:", data.onlineUsers.length);

        // Test sending a message
        setTimeout(() => {
          socket.emit("send-message", {
            text: "Hello from authenticated user!",
            type: "text",
          });
          console.log("✅ Test message sent");
        }, 1000);
      });

      socket.on("new-message", (message) => {
        console.log("✅ Received message:", message.text);
      });

      // Timeout
      setTimeout(() => {
        socket.disconnect();
        console.log("✅ WebSocket disconnected");
      }, 3000);
    });

    // 6. Test user profile
    console.log("\n6️⃣ Testing User Profile...");
    const profileResponse = await axios.get(`${API_URL}/auth/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    console.log("✅ Profile retrieved");
    console.log("   Username:", profileResponse.data.username);
    console.log("   Email:", profileResponse.data.email);

    // 7. Test logout
    console.log("\n7️⃣ Testing Logout...");
    await axios.post(
      `${API_URL}/auth/logout`,
      {},
      {
        withCredentials: true,
        headers: {
          Cookie: cookieJar ? cookieJar.join("; ") : "",
        },
      },
    );
    console.log("✅ Logout successful");

    console.log("\n🎉 All authentication tests passed!");
    process.exit(0);
  } catch (error) {
    console.error("\n❌ Test failed:", error.response?.data || error.message);
    process.exit(1);
  }
}

// Run tests
testAuthentication();
