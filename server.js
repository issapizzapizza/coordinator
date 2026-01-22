const express = require("express");

const app = express();
app.use(express.json());

const AUTH_KEYS = (process.env.AUTH_KEYS || process.env.AUTH_KEY || "change-me")
  .split(",")
  .map((k) => k.trim())
  .filter(Boolean);
const MAX_AGE_MS = 60 * 1000;

let lastBank = {
  placeId: null,
  jobId: null,
  ready: false,
  updatedAt: 0,
};

const traderSessions = new Map();
const traderQueue = [];
const TRADER_TTL_MS = 45 * 1000;

function requireAuth(req, res, next) {
  const token = req.headers["authorization"];
  if (!token || !AUTH_KEYS.includes(token)) {
    return res.status(401).json({ ok: false, error: "unauthorized" });
  }
  next();
}

app.get("/", (req, res) => {
  res.json({ ok: true, service: "trade-coordinator" });
});

app.post("/bank/heartbeat", requireAuth, (req, res) => {
  const { placeId, jobId, ready } = req.body || {};
  if (!placeId || !jobId) {
    return res.status(400).json({ ok: false, error: "missing placeId/jobId" });
  }
  lastBank = {
    placeId: String(placeId),
    jobId: String(jobId),
    ready: Boolean(ready),
    updatedAt: Date.now(),
  };
  return res.json({ ok: true });
});

app.get("/bank/where", requireAuth, (req, res) => {
  if (!lastBank.jobId) {
    return res.status(404).json({ ok: false, error: "no bank" });
  }
  const age = Date.now() - lastBank.updatedAt;
  if (age > MAX_AGE_MS) {
    return res.status(404).json({ ok: false, error: "stale" });
  }
  return res.json({
    ok: true,
    placeId: lastBank.placeId,
    jobId: lastBank.jobId,
    ready: lastBank.ready,
    ageMs: age,
  });
});

app.post("/trader/heartbeat", requireAuth, (req, res) => {
  const { jobId, userId, username } = req.body || {};
  if (!jobId) {
    return res.status(400).json({ ok: false, error: "missing jobId" });
  }
  const key = req.headers["authorization"] || "unknown";
  traderSessions.set(key, {
    jobId: String(jobId),
    userId: userId ? String(userId) : null,
    username: username ? String(username) : null,
    updatedAt: Date.now(),
  });
  return res.json({ ok: true });
});

app.get("/trader/active", requireAuth, (req, res) => {
  const now = Date.now();
  const list = [];
  for (const [key, info] of traderSessions.entries()) {
    if (!info || !info.updatedAt) {
      traderSessions.delete(key);
      continue;
    }
    if (now - info.updatedAt > TRADER_TTL_MS) {
      traderSessions.delete(key);
      continue;
    }
    list.push({ key, jobId: info.jobId, userId: info.userId, username: info.username, ageMs: now - info.updatedAt });
  }
  return res.json({ ok: true, traders: list });
});

app.post("/trader/joinqueue", requireAuth, (req, res) => {
  const { jobId, userId, username } = req.body || {};
  if (!jobId) {
    return res.status(400).json({ ok: false, error: "missing jobId" });
  }
  const key = req.headers["authorization"] || "unknown";
  if (!traderQueue.includes(key)) {
    traderQueue.push(key);
  }
  traderSessions.set(key, {
    jobId: String(jobId),
    userId: userId ? String(userId) : null,
    username: username ? String(username) : null,
    updatedAt: Date.now(),
  });
  return res.json({ ok: true, position: traderQueue.indexOf(key) + 1 });
});

app.post("/trader/done", requireAuth, (req, res) => {
  const key = req.headers["authorization"] || "unknown";
  const idx = traderQueue.indexOf(key);
  if (idx !== -1) {
    traderQueue.splice(idx, 1);
  }
  traderSessions.delete(key);
  return res.json({ ok: true });
});

app.get("/trader/queue", requireAuth, (req, res) => {
  const key = req.headers["authorization"] || "unknown";
  const position = traderQueue.indexOf(key);
  const pos = position === -1 ? null : position + 1;
  const bankReady = Boolean(lastBank.ready);
  return res.json({
    ok: true,
    position: pos,
    bankReady,
    placeId: lastBank.placeId,
    jobId: lastBank.jobId,
  });
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`coordinator listening on :${port}`);
});
