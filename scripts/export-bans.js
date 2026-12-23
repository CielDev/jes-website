// writes bans/bans.json from the litebans tables. everything in that file is public,
// so staff names, ips and silent punishments must never get past this script (or into the action log)
const fs = require("fs"), path = require("path"), net = require("net");
const mysql = require("mysql2/promise");

const out = path.join(__dirname, "..", "bans", "bans.json");
const tables = { b: "litebans_bans", m: "litebans_mutes", w: "litebans_warnings", k: "litebans_kicks" };
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function connect() {
  const env = process.env;
  const missing = ["DB_HOST", "DB_NAME", "DB_USER", "DB_PASS"].filter(k => !env[k]);
  if (missing.length) throw { code: "missing secrets: " + missing.join(", ") };
  const cfg = {
    host: env.DB_HOST.trim(), port: Number(env.DB_PORT) || 3306, database: env.DB_NAME.trim(),
    user: env.DB_USER.trim(), password: env.DB_PASS, charset: "utf8mb4", connectTimeout: 20000
  };
  try {
    // most mysql hosts use a self signed cert
    return await mysql.createConnection({ ...cfg, ssl: { rejectUnauthorized: false } });
  } catch (err) {
    if (err.code !== "HANDSHAKE_NO_SSL_SUPPORT") throw err;
    console.log("database has no tls, connecting without it");
    return mysql.createConnection(cfg);
  }
}

function punishments(db, kind) {
  let status = "''", until = "0";
  if (kind !== "k") {
    until = "until";
    // litebans only flips active when the player joins again, so plain expiry is left to the page.
    // otherwise the file would change (and commit) for nothing
    status = "CASE WHEN removed_by_name IS NOT NULL AND removed_by_name NOT IN ('', '#expired') THEN 'r'"
      + " WHEN active + 0 = 0 AND (until <= 0 OR until > UNIX_TIMESTAMP() * 1000) THEN " + (kind === "w" ? "'x'" : "'r'")
      + " ELSE 'a' END";
  }
  return db.query("SELECT id, uuid, reason, time, " + until + " AS ends, " + status + " AS status FROM " + tables[kind] + " WHERE silent + 0 = 0");
}

const plain = s => String(s || "")
  .replace(/[§&]#[0-9a-f]{6}|[§&][0-9a-fk-orx]/gi, "")
  .replace(/<\/?[a-z_#][^<>]*>/gi, "")
  .replace(/[\u0000-\u001f\u200b-\u200f\u2060\ufeff]+/g, " ");

async function staffRegex(db, seen) {
  const names = new Set(), ids = new Set();
  for (const k in tables) {
    // silent ones count here too, their staff can still be named in someone elses reason
    const cols = k === "k" ? [["banned_by_uuid", "banned_by_name"]] : [["banned_by_uuid", "banned_by_name"], ["removed_by_uuid", "removed_by_name"]];
    for (const [id, name] of cols) {
      const [rows] = await db.query("SELECT DISTINCT " + id + " AS id, " + name + " AS name FROM " + tables[k]);
      for (const r of rows) {
        if (r.name) names.add(plain(r.name).trim());
        if (r.id) ids.add(r.id.toLowerCase());
      }
    }
  }
  // old names of the same staff
  for (const h of seen) if (ids.has(h.uuid)) names.add(h.name);
  const list = [...names].map(n => n.replace(/^\./, "")).filter(n => n.length > 1 && !/^(console|#.*)$/i.test(n))
    .sort((a, b) => b.length - a.length).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return list.length ? new RegExp("(?<![a-z0-9_])\\.?(?:" + list.join("|") + ")(?:'?s)?(?![a-z0-9_])", "gi") : null;
}

function clean(reason, staff) {
  let s = plain(reason);
  s = s.replace(/(?<!\d)\d{1,3}\.\d{1,3}(?:\.(?:\d{1,3}|\*|x)){2}(?!\d)/gi, "[hidden]")
    .replace(/[0-9a-f:]*:[0-9a-f:.]+/gi, m => net.isIPv6(m.replace(/[.:]$/, "")) || net.isIPv6(m) ? "[hidden]" : m);
  if (staff) s = s.replace(staff, "[hidden]");
  return s.replace(/\s+/g, " ").trim().slice(0, 300);
}

async function run() {
  const db = await connect();
  try {
    const [hist] = await db.query("SELECT uuid, name, MAX(date) AS seen FROM litebans_history WHERE uuid IS NOT NULL AND name IS NOT NULL GROUP BY uuid, name");
    const seen = hist.map(h => ({ uuid: h.uuid.toLowerCase(), name: h.name, at: +new Date(h.seen) })).sort((a, b) => a.at - b.at);
    const nameOf = new Map(seen.map(h => [h.uuid, h.name]));
    const staff = await staffRegex(db, seen);

    const found = [];
    for (const k in tables) {
      const [rows] = await punishments(db, k);
      for (const r of rows) {
        const uuid = (r.uuid || "").toLowerCase();
        // ip only bans have #offline# or nothing here
        if (uuidRe.test(uuid)) found.push([k, r.id, uuid, clean(r.reason, staff), Number(r.time), Math.max(0, Number(r.ends)), r.status]);
      }
    }
    if (!found.length) throw { code: "no punishments came back, keeping the old file" };

    // players are numbered oldest first so a new ban doesnt renumber everybody
    found.sort((a, b) => a[4] - b[4] || a[0].localeCompare(b[0]) || a[1] - b[1]);
    const nr = new Map();
    for (const f of found) {
      if (!nr.has(f[2])) nr.set(f[2], nr.size);
      f[2] = nr.get(f[2]);
    }
    const players = [...nr.keys()].map(u => [u, nameOf.get(u) || "Unknown"]);
    const lines = a => a.map(x => JSON.stringify(x)).join(",\n");
    fs.writeFileSync(out, '{"players":[\n' + lines(players) + '\n],"rows":[\n' + lines(found.reverse()) + "\n]}\n");
    console.log(found.length + " punishments, " + players.length + " players");
  } finally {
    db.destroy();
  }
}

// mysql errors carry the host, user and query, only the code is safe to print
run().catch(err => {
  console.error("export failed: " + (err && err.code || err && err.name || "unknown"));
  process.exit(1);
});
