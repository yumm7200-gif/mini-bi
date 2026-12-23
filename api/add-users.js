// ใช้บนเครื่องตัวเอง: node add-users.js users.csv > users.sql  (บรรทัดละ: ชื่อผู้ใช้,รหัสผ่าน)
const fs = require("fs");
const crypto = require("crypto");
const lines = fs.readFileSync(process.argv[2], "utf8").replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
for (const line of lines) {
  const i = line.indexOf(",");
  const user = line.slice(0, i).trim().toLowerCase();
  const pass = line.slice(i + 1);
  if (i < 0 || !/^[a-z0-9_.-]{3,32}$/.test(user) || pass.length < 8 || pass.length > 128) {
    console.error("ข้าม (ชื่อหรือรหัสผ่านไม่ตรงเงื่อนไข): " + (user || "บรรทัดไม่มีชื่อ"));
    continue;
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = salt + ":" + crypto.scryptSync(pass, salt, 64).toString("hex");
  console.log(`INSERT INTO app.users(username,password_hash) VALUES('${user}','${hash}') ON CONFLICT(username) DO UPDATE SET password_hash=EXCLUDED.password_hash;`);
}
