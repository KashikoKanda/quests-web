// Bóc khối JSON Console -> token + bộ định danh, và dựng header 1:1 với client Discord.
function parseBlock(text) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  let body = raw;
  const a = body.indexOf("{"), b = body.lastIndexOf("}");
  if (a >= 0 && b > a) body = body.slice(a, b + 1);
  let o = null;
  try { o = JSON.parse(body); } catch { o = null; }
  if (!o) return null;
  const flat = {};
  const walk = (v, d = 0) => {
    if (!v || typeof v !== "object" || d > 3) return;
    for (const [k, val] of Object.entries(v)) {
      if (val && typeof val === "object") walk(val, d + 1);
      else if (val !== null && val !== undefined && flat[k] === undefined) flat[k] = val;
    }
  };
  walk(o);
  const pick = (...ks) => { for (const k of ks) { const v = flat[k]; if (v) return String(v); } return undefined; };
  const token = String(pick("t", "token", "access_token", "tokenValue") || "").replace(/^["'`]+|["'`]+$/g, "");
  if (!token) return null;
  const dec = (v) => { try { return Buffer.from(v, "base64").toString("utf8"); } catch { return ""; } };
  let sp = pick("sp", "superProperties");
  if (sp && !sp.trim().startsWith("{")) sp = dec(sp);
  return {
    token,
    ua: pick("ua", "userAgent") || "",
    sp: sp || "",
    fp: pick("fp", "fingerprint") || "",
    ii: pick("ii", "installationId") || "",
    locale: pick("l", "locale") || "en-US",
    tz: pick("tz", "timezone") || "Asia/Saigon",
    al: pick("al", "acceptLanguageHeader") || "en-US,en;q=0.9",
  };
}

function headers(id, { desktop = false } = {}) {
  const h = {
    authorization: id.token,
    "content-type": "application/json",
    accept: "*/*",
    "accept-language": id.al,
    "x-discord-locale": id.locale,
    "x-discord-timezone": id.tz,
  };
  if (id.ua) h["user-agent"] = id.ua;
  if (id.sp) h["x-super-properties"] = id.sp.trim().startsWith("{") ? Buffer.from(id.sp).toString("base64") : id.sp;
  if (id.fp) h["x-fingerprint"] = id.fp;
  if (id.ii) h["x-installation-id"] = id.ii;
  return h;
}

module.exports = { parseBlock, headers };
