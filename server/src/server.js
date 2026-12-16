require("dotenv").config();
const path = require("path");
const express = require("express");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const rateLimit = require("express-rate-limit");
const { pool, initDb } = require("./db");
const { authRequired, login, logout } = require("./auth");
const { analyseNote, askAboutNotes } = require("./ai");

if (process.env.NODE_ENV === "production") {
  if (!process.env.APP_PASSWORD) throw new Error("APP_PASSWORD must be configured in production.");
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 characters in production.");
  }
}

const app = express();
app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });
app.get("/api/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true, database: "connected", aiConfigured: Boolean(process.env.GEMINI_API_KEY) });
  } catch {
    res.status(503).json({ ok: false, database: "unavailable" });
  }
});

app.post("/api/auth/login", loginLimiter, login);
app.post("/api/auth/logout", logout);
app.get("/api/auth/me", authRequired, (req, res) => res.json({ authenticated: true }));

app.use("/api", authRequired);

function cleanText(value, max = 12000) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

app.get("/api/dashboard", async (req, res, next) => {
  try {
    const [notes, tasks, counts] = await Promise.all([
      pool.query("SELECT id,title,summary,category,created_at,updated_at FROM notes ORDER BY created_at DESC LIMIT 6"),
      pool.query("SELECT id,note_id,description,owner,due_date,priority,status,created_at FROM tasks ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END, due_date NULLS LAST, created_at DESC LIMIT 8"),
      pool.query(`SELECT
        (SELECT COUNT(*) FROM notes)::int AS notes,
        (SELECT COUNT(*) FROM tasks)::int AS tasks,
        (SELECT COUNT(*) FROM tasks WHERE status='done')::int AS completed,
        (SELECT COUNT(*) FROM tasks WHERE status <> 'done' AND due_date < CURRENT_DATE)::int AS overdue,
        (SELECT COUNT(*) FROM tasks WHERE status <> 'done')::int AS outstanding`)
    ]);
    res.json({ recentNotes: notes.rows, tasks: tasks.rows, stats: counts.rows[0] });
  } catch (err) { next(err); }
});

app.get("/api/notes", async (req, res, next) => {
  try {
    const result = await pool.query("SELECT * FROM notes ORDER BY created_at DESC LIMIT 100");
    res.json(result.rows);
  } catch (err) { next(err); }
});

app.post("/api/ai/analyse", async (req, res, next) => {
  try {
    const content = cleanText(req.body.content, 12000);
    if (content.length < 20) return res.status(400).json({ error: "Add at least 20 characters so the AI has enough context." });
    const result = await analyseNote(content);
    res.json(result);
  } catch (err) { next(err); }
});

app.post("/api/notes", async (req, res, next) => {
  const client = await pool.connect();
  try {
    const content = cleanText(req.body.content, 12000);
    const analysis = req.body.analysis || {};
    if (content.length < 20) return res.status(400).json({ error: "Your note is too short." });
    if (!analysis || typeof analysis.summary !== "string" || !Array.isArray(analysis.tasks)) {
      return res.status(400).json({ error: "Analyse the note before saving it." });
    }
    await client.query("BEGIN");
    const noteResult = await client.query(
      `INSERT INTO notes(title,content,summary,key_points,decisions,gaps,category)
       VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [
        cleanText(analysis.title, 120) || "Untitled note",
        content,
        cleanText(analysis.summary, 3000),
        JSON.stringify(Array.isArray(analysis.keyPoints) ? analysis.keyPoints.slice(0,20) : []),
        JSON.stringify(Array.isArray(analysis.decisions) ? analysis.decisions.slice(0,20) : []),
        JSON.stringify(Array.isArray(analysis.gaps) ? analysis.gaps.slice(0,30) : []),
        cleanText(analysis.category, 40) || "General"
      ]
    );
    const note = noteResult.rows[0];
    for (const task of analysis.tasks.slice(0,30)) {
      const due = typeof task.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(task.dueDate) ? task.dueDate : null;
      const priority = ["low","medium","high"].includes(task.priority) ? task.priority : "medium";
      const description = cleanText(task.description, 500);
      if (!description) continue;
      await client.query(
        `INSERT INTO tasks(note_id,description,owner,due_date,priority,source_quote)
         VALUES($1,$2,$3,$4,$5,$6)`,
        [note.id, description, cleanText(task.owner,100) || null, due, priority, cleanText(task.sourceQuote,500)]
      );
    }
    await client.query("COMMIT");
    res.status(201).json(note);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    next(err);
  } finally { client.release(); }
});

app.delete("/api/notes/:id", async (req, res, next) => {
  try {
    const result = await pool.query("DELETE FROM notes WHERE id=$1 RETURNING id", [req.params.id]);
    if (!result.rowCount) return res.status(404).json({ error: "Note not found." });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

app.get("/api/tasks", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT t.*, n.title AS note_title FROM tasks t
       LEFT JOIN notes n ON n.id=t.note_id
       ORDER BY CASE t.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END,
       t.due_date NULLS LAST, t.created_at DESC LIMIT 300`
    );
    res.json(result.rows);
  } catch (err) { next(err); }
});

app.patch("/api/tasks/:id", async (req, res, next) => {
  try {
    const allowed = ["open", "in_progress", "done"];
    const status = req.body.status;
    if (!allowed.includes(status)) return res.status(400).json({ error: "Invalid task status." });
    const result = await pool.query(
      "UPDATE tasks SET status=$1,updated_at=NOW() WHERE id=$2 RETURNING *",
      [status, req.params.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: "Task not found." });
    res.json(result.rows[0]);
  } catch (err) { next(err); }
});

app.post("/api/ai/ask", async (req, res, next) => {
  try {
    const question = cleanText(req.body.question, 1000);
    if (question.length < 3) return res.status(400).json({ error: "Enter a question first." });
    const [notes, tasks] = await Promise.all([
      pool.query("SELECT title,content,summary,decisions FROM notes ORDER BY created_at DESC LIMIT 25"),
      pool.query("SELECT description,owner,due_date,status FROM tasks ORDER BY created_at DESC LIMIT 100")
    ]);
    if (!notes.rowCount) return res.status(400).json({ error: "Save at least one note before asking questions." });
    const answer = await askAboutNotes(question, notes.rows, tasks.rows);
    res.json({ answer });
  } catch (err) { next(err); }
});

const clientDist = path.join(__dirname, "../../client/dist/momentum-ai");
app.use(express.static(clientDist));
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return res.status(404).json({ error: "API route not found." });
  res.sendFile(path.join(clientDist, "index.html"), err => { if (err) next(err); });
});

app.use((err, req, res, next) => {
  console.error(err);
  const status = Number(err.status) || 500;
  res.status(status).json({ error: status >= 500 ? (err.message || "Something went wrong.") : err.message });
});

const port = process.env.PORT || 10000;
initDb().then(() => {
  app.listen(port, () => console.log(`Momentum AI listening on ${port}`));
}).catch(err => {
  console.error("Database initialisation failed:", err.message);
  process.exit(1);
});
