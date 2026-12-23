// สมัครสมาชิก / ล็อกอิน / เก็บงานของผู้ใช้
const crypto = require("crypto");
const express = require("express");
const rateLimit = require("express-rate-limit");
const scrypt = require("util").promisify(crypto.scrypt);
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const wrap = (f) => (req, res, next) => f(req, res).catch(next);

module.exports = function auth(app, db) {
  const limiter = rateLimit({ windowMs: 15 * 60_000, limit: 20 });
  const small = express.json({ limit: "2kb" });
  const read = (b) => [String(b?.username || "").trim().toLowerCase(), String(b?.password || "")];
  const session = async (userId, username) => {
    const token = crypto.randomBytes(32).toString("hex");
    await db.query("INSERT INTO app.sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '30 days')", [sha(token), userId]);
    return { token, username };
  };
  app.post("/api/auth/register", limiter, small, wrap(async (req, res) => {
    const [u, p] = read(req.body);
    if (!/^[a-z0-9_.-]{3,32}$/.test(u)) return res.status(400).json({ message: "ชื่อผู้ใช้ต้องเป็น a-z 0-9 _ . - ยาว 3–32 ตัว" });
    if (p.length < 8 || p.length > 128) return res.status(400).json({ message: "รหัสผ่านต้องยาว 8–128 ตัว" });
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = `${salt}:${(await scrypt(p, salt, 64)).toString("hex")}`;
    const r = await db.query("INSERT INTO app.users(username,password_hash) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id", [u, hash]);
    if (!r.rows.length) return res.status(409).json({ message: "ชื่อผู้ใช้นี้มีแล้ว" });
    res.json(await session(r.rows[0].id, u));
  }));
  app.post("/api/auth/login", limiter, small, wrap(async (req, res) => {
    const [u, p] = read(req.body);
    const { rows: [x] } = await db.query("SELECT id,password_hash FROM app.users WHERE username=$1", [u]);
    const [salt, hex] = (x?.password_hash || `0:${"0".repeat(128)}`).split(":");
    const ok = crypto.timingSafeEqual(await scrypt(p.slice(0, 128), salt, 64), Buffer.from(hex, "hex"));
    if (!x || !ok) return res.status(401).json({ message: "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" });
    res.json(await session(x.id, u));
  }));

  const guard = async (req, res, next) => {
    try {
      const t = (req.get("authorization") || "").replace(/^Bearer /, "");
      const { rows: [s] } = await db.query("SELECT user_id FROM app.sessions WHERE token_hash=$1 AND expires_at>now()", [sha(t)]);
      if (!s) return res.status(401).json({ message: "กรุณาล็อกอิน" });
      req.userId = s.user_id; req.tokenHash = sha(t); next();
    } catch (e) { next(e); }
  };
  app.use(["/api/datasets", "/api/query", "/api/projects"], guard);
  app.post("/api/auth/logout", guard, wrap(async (req, res) => {
    await db.query("DELETE FROM app.sessions WHERE token_hash=$1", [req.tokenHash]); res.json({ ok: true });
  }));
  app.get("/api/projects", wrap(async (req, res) => {
    const r = await db.query("SELECT name,version,updated_at FROM app.projects WHERE user_id=$1 ORDER BY updated_at DESC", [req.userId]);
    res.json({ projects: r.rows });
  }));
  app.get("/api/projects/:name", wrap(async (req, res) => {
    const { rows: [p] } = await db.query("SELECT data,version FROM app.projects WHERE user_id=$1 AND name=$2", [req.userId, req.params.name]);
    p ? res.json(p) : res.status(404).json({ message: "ไม่พบงาน" });
  }));
  app.put("/api/projects/:name", express.json({ limit: "8mb" }), wrap(async (req, res) => {
    const { data, version = 0 } = req.body || {}, name = req.params.name;
    if (!data || name.length > 200) return res.status(400).json({ message: "ข้อมูลไม่ถูกต้อง" });
    const count = await db.query("SELECT count(*)::int AS n FROM app.projects WHERE user_id=$1 AND name<>$2", [req.userId, name]);
    if (count.rows[0].n >= 20) return res.status(400).json({ message: "เก็บได้สูงสุด 20 งาน" });
    const r = await db.query(
      `INSERT INTO app.projects AS p(user_id,name,data) VALUES($1,$2,$3)
       ON CONFLICT(user_id,name) DO UPDATE SET data=EXCLUDED.data, version=p.version+1, updated_at=now() WHERE p.version=$4
       RETURNING version`, [req.userId, name, JSON.stringify(data), Number(version) || 0]);
    r.rows.length ? res.json(r.rows[0]) : res.status(409).json({ message: "งานนี้ถูกแก้จากเครื่องอื่น" });
  }));
  app.delete("/api/projects/:name", wrap(async (req, res) => {
    await db.query("DELETE FROM app.projects WHERE user_id=$1 AND name=$2", [req.userId, req.params.name]); res.json({ ok: true });
  }));
};
