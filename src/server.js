require("dotenv").config();
require("../index");
const app = require("./app");
const connectDB = require("./config/db");
const PORT = process.env.PORT || 5000;
async function start() {
  try {
    await connectDB();
    app.listen(PORT, "0.0.0.0", () => console.log(`LT server listening on port ${PORT}`));
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exitCode = 1;
  }
}
start();
