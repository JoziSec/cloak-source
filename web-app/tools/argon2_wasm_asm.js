// Assembles argon2_fill.wat and prints its base64 (paste into argon2.js as ARGON2_FILL_WASM). Build-time only; needs `npm i wabt`.
const fs = require("fs"), path = require("path");
require("wabt")().then((w) => {
  const mod = w.parseWat("argon2_fill.wat", fs.readFileSync(path.join(__dirname, "argon2_fill.wat"), "utf8"));
  const { buffer } = mod.toBinary({});
  process.stdout.write(Buffer.from(buffer).toString("base64") + "\n");
});
