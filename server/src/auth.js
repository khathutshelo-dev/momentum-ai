const crypto = require("crypto");

const COOKIE_NAME = "momentum_session";
const DAY = 24 * 60 * 60 * 1000;

function sign(value) {
  return crypto.createHmac("sha256", process.env.SESSION_SECRET).update(value).digest("hex");
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function createToken() {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + DAY })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function validToken(token) {
  if (!token || !process.env.SESSION_SECRET) return false;
  const [payload, signature] = token.split(".");
  if (!payload || !signature || !safeEqual(signature, sign(payload))) return false;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString()).exp > Date.now();
  } catch {
    return false;
  }
}

function authRequired(req, res, next) {
  // Local development can run without a password. Production always requires one.
  if (process.env.NODE_ENV !== "production" && !process.env.APP_PASSWORD) return next();
  if (validToken(req.cookies[COOKIE_NAME])) return next();
  return res.status(401).json({ error: "Please sign in to continue." });
}

function login(req, res) {
  if (!process.env.APP_PASSWORD) {
    if (process.env.NODE_ENV === "production") {
      return res.status(503).json({ error: "App password is not configured." });
    }
    return res.json({ ok: true, developmentMode: true });
  }
  if (!safeEqual(req.body.password || "", process.env.APP_PASSWORD)) {
    return res.status(401).json({ error: "That password is not correct." });
  }
  res.cookie(COOKIE_NAME, createToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: DAY,
    path: "/"
  });
  return res.json({ ok: true });
}

function logout(req, res) {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/"
  });
  res.json({ ok: true });
}

module.exports = { authRequired, login, logout };
