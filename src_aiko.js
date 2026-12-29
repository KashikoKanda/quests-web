// Bộ header lấy nguyên từ repo aiko-chan-ai/Discord-Quest-Auto-Completion-Selfbot:
// MỘT bộ định danh desktop Discord cố định cho MỌI request (đọc, enroll, heartbeat, video).
const { randomUUID } = require("crypto");

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) discord/1.0.9236 Chrome/138.0.7204.251 Electron/37.6.0 Safari/537.36";

// Giữ cố định trong suốt vòng đời process để mọi request cùng một danh tính.
const PROPERTIES = {
  os: "Windows",
  browser: "Discord Client",
  release_channel: "stable",
  client_version: "1.0.9236",
  os_version: "10.0.19045",
  os_arch: "x64",
  app_arch: "x64",
  system_locale: "en-US",
  has_client_mods: false,
  client_launch_id: randomUUID(),
  browser_user_agent: USER_AGENT,
  browser_version: "37.6.0",
  os_sdk_version: "19045",
  client_build_number: 539951,
  native_build_number: 81687,
  client_event_source: null,
  launch_signature: randomUUID(),
  client_heartbeat_session_id: randomUUID(),
  client_app_state: "focused",
};

const SP_B64 = Buffer.from(JSON.stringify(PROPERTIES)).toString("base64");

function makeHeaders(token) {
  const t = String(token || "").replace(/^Bot\s+/i, "").trim();
  return {
    authorization: t,
    "accept-language": "vi",
    "x-debug-options": "bugReporterEnabled",
    "x-discord-locale": "en-US",
    "x-discord-timezone": "Asia/Saigon",
    "user-agent": USER_AGENT,
    origin: "https://discord.com",
    referer: "https://discord.com/channels/@me",
    pragma: "no-cache",
    priority: "u=1, i",
    "sec-ch-ua": '"Not)A;Brand";v="8", "Chromium";v="138"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"Windows"',
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-origin",
    "x-super-properties": SP_B64,
    "content-type": "application/json",
  };
}

module.exports = { makeHeaders, USER_AGENT, PROPERTIES };
