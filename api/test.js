const assert = require("assert"); const http = require("http");
const { createApp, validateSql } = require("./server");
for (const ok of ["select 1", "SELECT * FROM sales;", "with a as (select 1) select * from a", "select 'drop table x'"]) assert.strictEqual(validateSql(ok), null, ok);
for (const bad of ["delete from sales", "select 1; drop table sales", "update sales set qty=1", "insert into sales values (1)", "select pg_sleep(10)", "", 5, "create table x(a int)"]) assert.ok(validateSql(bad), String(bad));
const fakePool = { query: async () => ({ rows: [] }), connect: async () => ({ query: async (q) => (/SELECT \*/.test(q) ? { fields: [{ name: "a" }], rows: [{ a: 1 }], rowCount: 1 } : {}), release() {} }) };
const srv = createApp(fakePool, { CORS_ORIGINS: "https://app.example" }).listen(0, async () => {
  const port = srv.address().port; const call = (method, p, body, origin) => new Promise((res) => { const r = http.request({ port, path: p, method, headers: { "content-type": "application/json", ...(origin ? { origin } : {}) } }, (x) => { let d = ""; x.on("data", (c) => (d += c)); x.on("end", () => res({ s: x.statusCode, h: x.headers, b: d })); }); r.end(body && JSON.stringify(body)); });
  assert.strictEqual((await call("POST", "/api/query", { sql: "select 1" }, "https://app.example")).h["access-control-allow-origin"], "https://app.example");
  assert.strictEqual((await call("GET", "/api/health", null, "https://evil.example")).s, 403);
  assert.strictEqual((await call("POST", "/api/query", { sql: "drop table sales" })).s, 400);
  assert.strictEqual(JSON.parse((await call("POST", "/api/query", { sql: "select 1" })).b).rowCount, 1);
  console.log("all API tests passed"); srv.close();
});
