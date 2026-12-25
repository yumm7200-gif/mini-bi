// ล็อกอิน (เพิ่มผู้ใช้ด้วย add-users.js)  / เก็บงานของผู้ใช้
const crypto = require("crypto");
const express = require("express");
const rateLimit = require("express-rate-limit");
const scrypt = require("util").promisify(crypto.scrypt);
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const wrap = (f) => (req, res, next) => f(req, res).catch(next);

module.exports = function auth(app, db, live=null) {
  const limiter = rateLimit({ windowMs: 15 * 60_000, limit: 20 });
  const small = express.json({ limit: "2kb" });
  const read = (b) => [String(b?.username || "").trim().toLowerCase(), String(b?.password || "")];
  const session = async (userId, username) => {
    const token = crypto.randomBytes(32).toString("hex");
    await db.query("INSERT INTO app.sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '30 days')", [sha(token), userId]);
    return { token, username };
  };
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
  const {setupShares,PROJECT_PREFIX}=require("./shares");
  setupShares(app, db, guard, live);
  app.use("/api/projects/:name",(req,res,next)=>req.params.name.startsWith(PROJECT_PREFIX)?res.status(404).json({message:"ไม่พบงาน"}):next());
  app.post("/api/auth/logout", guard, wrap(async (req, res) => {
    await db.query("DELETE FROM app.sessions WHERE token_hash=$1", [req.tokenHash]); live?.logout(req.tokenHash); res.json({ ok: true });
  }));
  app.get("/api/projects", wrap(async (req, res) => {
    const r = await db.query("SELECT name,version,updated_at,pinned FROM app.projects WHERE user_id=$1 AND left(name,length($2))<>$2 ORDER BY pinned DESC,updated_at DESC", [req.userId,PROJECT_PREFIX]);
    res.json({ projects: r.rows });
  }));
  app.get("/api/projects/:name", wrap(async (req, res) => {
    const { rows: [p] } = await db.query("SELECT data,version FROM app.projects WHERE user_id=$1 AND name=$2", [req.userId, req.params.name]);
    p ? res.json(p) : res.status(404).json({ message: "ไม่พบงาน" });
  }));
  app.put("/api/projects/:name/pin", small, wrap(async (req, res) => {
    if (typeof req.body?.pinned !== "boolean") return res.status(400).json({ message: "สถานะปักหมุดไม่ถูกต้อง" });
    const { rows: [p] } = await db.query(
      "UPDATE app.projects SET pinned=$3 WHERE user_id=$1 AND name=$2 RETURNING name,pinned",
      [req.userId, req.params.name, req.body.pinned]);
    p ? res.json(p) : res.status(404).json({ message: "ไม่พบงาน" });
  }));
  app.put("/api/projects/:name", express.json({ limit: "8mb" }), wrap(async (req, res) => {
    const { data, version = 0 } = req.body || {}, name = req.params.name;
    if (!data || name.length > 200) return res.status(400).json({ message: "ข้อมูลไม่ถูกต้อง" });
    const presentation = "__mini_bi_presentation_v1__";
    if (name === presentation && (data.kind !== "mini-bi-presentation-v1" || (data.doc != null && !Array.isArray(data.doc.pages)))) return res.status(400).json({ message: "ข้อมูลแดชบอร์ดไม่ถูกต้อง" });
    const count = await db.query("SELECT count(*)::int AS n FROM app.projects WHERE user_id=$1 AND name<>$2 AND name<>$3 AND left(name,length($4))<>$4", [req.userId, name, presentation,PROJECT_PREFIX]);
    if (name !== presentation && count.rows[0].n >= 20) return res.status(400).json({ message: "เก็บได้สูงสุด 20 งาน" });
    const expected = Number(version);
    if (!Number.isSafeInteger(expected) || expected < 0) return res.status(400).json({ message: "เวอร์ชันงานไม่ถูกต้อง" });
    // A previously saved version must never recreate a deleted project.
    const r = expected === 0
      ? await db.query(
        "INSERT INTO app.projects(user_id,name,data) VALUES($1,$2,$3) ON CONFLICT(user_id,name) DO NOTHING RETURNING version",
        [req.userId, name, JSON.stringify(data)])
      : await db.query(
        "UPDATE app.projects SET data=$3, version=version+1, updated_at=now() WHERE user_id=$1 AND name=$2 AND version=$4 RETURNING version",
        [req.userId, name, JSON.stringify(data), expected]);
    r.rows.length ? res.json(r.rows[0]) : res.status(409).json({ message: "งานนี้ถูกแก้จากเครื่องอื่น" });
  }));
  app.delete("/api/projects/:name", wrap(async (req, res) => {
    await db.query("DELETE FROM app.projects WHERE user_id=$1 AND name=$2", [req.userId, req.params.name]); res.json({ ok: true });
  }));
};

