require("dotenv").config();
require("../index");
const app = require("./app");
const PORT = process.env.PORT || 5000;

app.listen(PORT, "0.0.0.0", () => {
  console.log(`LT server listening on port ${PORT}`);
});
