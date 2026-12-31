const express = require("express");
const { spawn } = require("child_process");
const crypto = require("crypto");
const path = require("path");
const { parseBlock, headers: blockHeaders } = require("./src_identity.js");
const { makeHeaders } = require("./src_aiko.js");

const API = "https://discord.com/api/v9";
const PORT = process.env.PORT || 8080;
const sessions = new Map(); // sid -> identity

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

const sid = () => crypto.randomBytes(16).toString("hex");

async function dapi(id, method, p, body, opts = {}) {
  // UU TIEN bo dinh danh 1:1 trong khoi Console. Chi khi chi co token tran moi
  // dung bo desktop cua aiko (va chi an toan cho request DOC).
  const r = await fetch(API + p, {
    method,
    headers: id.mode === "client" || opts.client || !id.ua ? makeHeaders(id.token) : blockHeaders(id, opts),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: r.status, json, text };
}

function auth(req, res) {
  const key = req.body?.sid || req.query.sid;
  const id = key && sessions.get(key);
  if (!id) { res.status(401).json({ error: "Chưa kết nối hoặc phiên đã hết." }); return null; }
  return id;
}

app.post("/api/session", async (req, res) => {
  const raw = String(req.body?.block || "").trim();
  let id = parseBlock(raw);
  // Cho phep TOKEN TRAN: khong co khoi JSON thi coi la token va dung bo client chinh thuc.
  if (!id && /^[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{10,}$/.test(raw)) {
    id = { token: raw, ua: "", sp: "", fp: "", ii: "", locale: "en-US", tz: "Asia/Saigon", al: "en-US" };
  }
  if (!id) return res.status(400).json({ error: "Dán khối JSON Console hoặc token trần." });
  // Che do phai duoc dat TRUOC request dau tien, neu khong chinh buoc xac thuc da mang dinh danh khoi.
  id.mode = req.body?.mode === "client" ? "client" : (id.ua ? "block" : "client");
  const mode = id.mode;
  const me = await dapi(id, "GET", "/users/@me");
  if (me.status !== 200) {
    return res.status(me.status === 401 ? 401 : 502).json({ error: me.json?.message || `Discord trả ${me.status}`, code: me.json?.code });
  }
  const key = sid();
  sessions.set(key, id);
  const q = await dapi(id, "GET", "/quests/@me");
  res.json({
    sid: key,
    mode,
    profile: { id: me.json.id, username: me.json.username, global_name: me.json.global_name, avatar: me.json.avatar },
    quests: q.status === 200 ? q.json.quests || [] : [],
    questsError: q.status === 200 ? null : q.json?.message || `Discord trả ${q.status}`,
  });
});

async function listQuests(req, res) {
  const id = auth(req, res); if (!id) return;
  const q = await dapi(id, "GET", "/quests/@me");
  res.status(q.status).json(q.json || { error: q.text.slice(0, 200) });
}
app.get("/api/quests", listQuests);
app.post("/api/quests", listQuests);

const fromDiscord = (q, fallback) => {
  if (q.json) return { ...q.json, source: "discord", discordStatus: q.status };
  if (q.status === 404) return { source: "discord", discordStatus: 404, error: "Quest không tồn tại hoặc đã hết hạn (404 từ Discord)" };
  return { source: "discord", discordStatus: q.status, error: (fallback || q.text || "").slice(0, 200) };
};

app.post("/api/enroll", async (req, res) => {
  const id = auth(req, res); if (!id) return;
  const b = req.body || {};
  // Body that Discord accepts (location 11 = QUEST_HOME_DESKTOP).
  const body = {
    location: Number(b.location) || 11,
    is_targeted: false,
    metadata_sealed: null,
    traffic_metadata_raw: b.trafficRaw ?? null,
    traffic_metadata_sealed: b.trafficSealed ?? null,
  };
  const q = await dapi(id, "POST", `/quests/${encodeURIComponent(b.questId)}/enroll`, body);
  res.status(q.status).json(fromDiscord(q));
});

app.post("/api/heartbeat", async (req, res) => {
  const id = auth(req, res); if (!id) return;
  // Discord doi application_id + terminal (thieu application_id -> 400).
  const body = { application_id: req.body.applicationId, terminal: !!req.body.terminal };
  // Heartbeat theo DUNG che do owner chon:
  //  - "client": doi sang bo client Discord (heartbeat 200 nhung da 4 lan lam token chet)
  //  - "block" (mac dinh): giu nguyen khoi JSON 1:1, an toan cho token
  const q = await dapi(id, "POST", `/quests/${encodeURIComponent(req.body.questId)}/heartbeat`, body, { client: id.mode === "client" });
  res.status(q.status).json(fromDiscord(q));
});

app.post("/api/video", async (req, res) => {
  const id = auth(req, res); if (!id) return;
  const q = await dapi(id, "POST", `/quests/${encodeURIComponent(req.body.questId)}/video-progress`, { timestamp: Number(req.body.timestamp) || 0 });
  res.status(q.status).json(fromDiscord(q));
});

app.post("/api/claim", async (req, res) => {
  const id = auth(req, res); if (!id) return;
  // Nhan thuong: POST thuong, cung dinh danh khoi JSON -> khong doi danh tinh.
  const q = await dapi(id, "POST", `/quests/${encodeURIComponent(req.body.questId)}/claim-reward`, {});
  res.status(q.status).json(fromDiscord(q));
});


// ── CLI trong container: chạy HieuTool (token trần) mà không cần Shell của Render ──
let cliProc = null;
let cliBuf = [];
const stripAnsi = (t) => t.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "").replace(/\x1bc/g, "");

function pushCli(chunk) {
  const text = stripAnsi(chunk.toString());
  for (const line of text.split("\n")) if (line.trim()) cliBuf.push(line.slice(0, 400));
  if (cliBuf.length > 600) cliBuf = cliBuf.slice(-600);
}

app.post("/api/cli/run", async (req, res) => {
  const token = String(req.body?.token || "").trim();
  if (!token) return res.status(400).json({ error: "Cần token Discord (token trần)." });
  if (cliProc && cliProc.exitCode === null) { try { cliProc.kill("SIGKILL"); } catch {} }
  cliBuf = [];
  cliBuf.push(`[cli] bắt đầu ${new Date().toISOString()}`);
  // Kiem token TRUOC khi chay CLI, bang dung bo header ma CLI se dung.
  // 200 = token con song luc bat dau; 401 = token da chet tu truoc.
  try {
    const { makeHeaders: mk } = require("./src_aiko.js");
    const pre = await fetch("https://discord.com/api/v9/users/@me", { headers: mk(token) });
    const body = await pre.text();
    let who = "";
    try { const j = JSON.parse(body); who = j.username ? " @" + j.username : ""; } catch {}
    cliBuf.push(`[check] /users/@me truoc khi chay: HTTP ${pre.status}${who}`);
    if (pre.status === 401) cliBuf.push("[check] Token đã chết TRƯỚC khi CLI chạy — không phải CLI giết.");
  } catch (e) {
    cliBuf.push(`[check] không gọi được Discord: ${e.message}`);
  }
  try {
    cliProc = spawn(process.execPath, ["node_modules/tsx/dist/cli.mjs", "cli/farm.ts"], {
      cwd: __dirname,
      env: { ...process.env, TOKEN: token, FORCE_COLOR: "0", NO_COLOR: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    cliProc.stdout.on("data", pushCli);
    cliProc.stderr.on("data", pushCli);
    cliProc.on("exit", (code) => cliBuf.push(`[cli] kết thúc, exit ${code}`));
    cliProc.on("error", (e) => cliBuf.push(`[cli] lỗi spawn: ${e.message}`));
  } catch (e) {
    cliBuf.push(`[cli] lỗi: ${e.message}`);
    return res.status(500).json({ error: e.message });
  }
  res.json({ started: true });
});

app.get("/api/cli/log", (_req, res) =>
  res.json({ lines: cliBuf.slice(-250), running: !!cliProc && cliProc.exitCode === null })
);

app.post("/api/cli/stop", (_req, res) => {
  if (cliProc && cliProc.exitCode === null) { try { cliProc.kill("SIGKILL"); } catch {} }
  res.json({ stopped: true });
});

app.get("/health", (_req, res) => res.json({ ok: true, sessions: sessions.size }));
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, () => console.log(`quests-web listening on ${PORT}`));
