const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const { Pool, types } = require("pg");

types.setTypeParser(1082, (v) => v); // date -> "YYYY-MM-DD" (ไม่เลื่อนตาม timezone)

const BLOCKED = /\b(insert|update|delete|drop|alter|create|grant|revoke|truncate|copy|call|do|vacuum|pg_sleep|pg_read_file|lo_import|lo_export)\b/i;

function validateSql(sql) {
  if (typeof sql !== "string") return "sql ต้องเป็นข้อความ";
  let s = sql.trim().replace(/;+\s*$/, "");
  if (!s || s.length > 5000) return "sql ว่างหรือยาวเกิน 5000 ตัวอักษร";
  if (s.includes(";")) return "อนุญาตคำสั่งเดียวเท่านั้น";
  if (!/^(select|with)\b/i.test(s)) return "อนุญาตเฉพาะ SELECT / WITH";
  if (BLOCKED.test(s.replace(/'(?:[^']|'')*'/g, "''"))) return "พบคำสั่งที่ไม่อนุญาต";
  return null;
}

function createApp(pool, env = process.env, appDb = null) {
  const app = express();
  const origins = (env.CORS_ORIGINS || "").split(",").map((x) => x.trim()).filter(Boolean);
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(cors({
    origin: (origin, cb) => (!origin || origins.includes(origin) ? cb(null, true) : cb(new Error("CORS: origin ไม่ได้รับอนุญาต"))),
    methods: ["GET", "POST", "PUT", "DELETE"],
  }));
  const json = express.json({ limit: "20kb" });
  app.use((req, res, next) => (/^\/api\/(projects|auth|shares?|collab|canvas-projects)(?:\/|$)/i.test(req.path) ? next() : json(req, res, next)));
  const livePath=req=>/^\/api\/(collab|canvas-projects)\/[^/]+\/sync$/.test(req.path);
  app.use(rateLimit({ windowMs: 60_000, limit: 60, skip:livePath, standardHeaders: true, legacyHeaders: false }));
  app.use(rateLimit({ windowMs: 60_000, limit: 240, skip:req=>!livePath(req), standardHeaders: true, legacyHeaders: false }));
  app.use((req, res, next) => {
    const publicShare = /^\/api\/share\/[a-f0-9]{48}$/.test(req.path) && req.method === "GET" || /^\/api\/share\/[a-f0-9]{48}\/(?:open|filter)$/.test(req.path) && req.method === "POST";
    if (env.API_KEY && !publicShare && req.path !== "/api/health" && req.get("x-api-key") !== env.API_KEY)
      return res.status(401).json({ message: "unauthorized" });
    next();
  });

  if (appDb) {
    // HTTP endpoints remain available if the WebSocket transport is disabled.
    const live=env.API_KEY?null:require("./shares").makeLiveCollab(appDb);
    app.locals.liveCollab=live;
    require("./auth")(app,appDb,live);
  }

  app.get("/api/health", (_req, res) => res.json({ ok: true, env: env.APP_ENV || "dev" }));

  app.get("/api/datasets", async (_req, res, next) => {
    try {
      const { rows } = await pool.query(
        `SELECT c.table_name AS name, t.table_type AS type, c.column_name, c.data_type
           FROM information_schema.columns c
           JOIN information_schema.tables t USING (table_schema, table_name)
          WHERE c.table_schema = 'public' ORDER BY c.table_name, c.ordinal_position`);
      const map = new Map();
      for (const r of rows) {
        if (!map.has(r.name)) map.set(r.name, { name: r.name, type: r.type, columns: [] });
        map.get(r.name).columns.push({ name: r.column_name, type: r.data_type });
      }
      res.json({ datasets: [...map.values()] });
    } catch (e) { next(e); }
  });

  app.post("/api/query", async (req, res, next) => {
    const bad = validateSql(req.body?.sql);
    if (bad) return res.status(400).json({ message: bad });
    const limit = Math.min(Math.max(parseInt(req.body.limit, 10) || 1000, 1), 10000);
    const sql = req.body.sql.trim().replace(/;+\s*$/, "");
    let client;
    try {
      client = await pool.connect();
      await client.query("BEGIN READ ONLY");
      await client.query("SET LOCAL statement_timeout = 5000");
      const r = await client.query(`SELECT * FROM (${sql}) AS q LIMIT $1`, [limit]);
      await client.query("ROLLBACK");
      res.json({ columns: r.fields.map((f) => f.name), rows: r.rows, rowCount: r.rowCount });
    } catch (e) {
      if (client) await client.query("ROLLBACK").catch(() => {});
      if (e.code) return res.status(400).json({ message: e.message });
      next(e);
    } finally { client?.release(); }
  });

  app.use((err, req, res, _next) => {
    if (/^\/api\/(shares?|collab|canvas-projects)(?:\/|$)/.test(req.path)) {
      res.set("Cache-Control", "no-store, private");
      if (err.type === "entity.parse.failed") return res.status(400).json({ message: "ข้อมูล JSON ไม่ถูกต้อง" });
      if (err.type !== "entity.too.large" && !/CORS/.test(err.message)) console.error("Share API error", err.code || err.type || err.name);
      return res.status(err.type === "entity.too.large" ? 413 : /CORS/.test(err.message) ? 403 : 500).json({ message: err.type === "entity.too.large" ? "พรีเซนต์ใหญ่เกิน 8 MB" : "ไม่สามารถดำเนินการกับลิงก์ได้" });
    }
    const cors = /CORS/.test(err.message);
    if (err.type === "entity.too.large") return res.status(413).json({ message: "ไฟล์ใหญ่เกินไป (สูงสุด 8 MB)" });
    if (!cors) console.error(err);
    res.status(cors ? 403 : 500).json({ message: cors ? err.message : "เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์" });
  });
  return app;
}

module.exports = { createApp, validateSql };

if (require.main === module) {
  const url = process.env.APP_ENV === "prod" ? process.env.DATABASE_URL_PROD : process.env.DATABASE_URL_DEV;
  if (!url) { console.error("ไม่พบ DATABASE_URL_* ใน .env"); process.exit(1); }
  const pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 30_000 });
  const port = process.env.PORT || 3000;
  const appDb = process.env.DATABASE_URL_APP ? new Pool({ connectionString: process.env.DATABASE_URL_APP, max: 3 }) : null;
  const app=createApp(pool,process.env,appDb),server=app.listen(port,()=>console.log(`Mini BI API [${process.env.APP_ENV || "dev"}] :${port}`));
  const live=app.locals.liveCollab;
  if(live){
    live.attach(server,(process.env.CORS_ORIGINS||"").split(",").map(v=>v.trim()).filter(Boolean));
    process.once("SIGTERM",async()=>{await live.shutdown();server.close(()=>process.exit(0));setTimeout(()=>process.exit(0),5000).unref()});
  }
}

