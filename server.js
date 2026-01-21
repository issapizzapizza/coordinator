const express = require("express");

const app = express();
app.use(express.json());

const AUTH_KEY = process.env.AUTH_KEY || "change-me";
const MAX_AGE_MS = 60 * 1000;

let lastBank = {
  placeId: null,
  jobId: null,
  updatedAt: 0,
};

function requireAuth(req, res, next) {
  const token = req.headers["authorization"];
  if (!token || token !== AUTH_KEY) {
    return res.status(401).json({ ok: false, error: "unauthorized" });
  }
  next();
}

app.get("/", (req, res) => {
  res.json({ ok: true, service: "trade-coordinator" });
});

app.post("/bank/heartbeat", requireAuth, (req, res) => {
  const { placeId, jobId } = req.body || {};
  if (!placeId || !jobId) {
    return res.status(400).json({ ok: false, error: "missing placeId/jobId" });
  }
  lastBank = {
    placeId: String(placeId),
    jobId: String(jobId),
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
  return res.json({ ok: true, placeId: lastBank.placeId, jobId: lastBank.jobId, ageMs: age });
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`coordinator listening on :${port}`);
});
