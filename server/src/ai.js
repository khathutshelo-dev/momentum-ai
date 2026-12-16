const AI_URL = "https://generativelanguage.googleapis.com/v1beta/models";

const responseSchema = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    category: { type: "STRING" },
    summary: { type: "STRING" },
    keyPoints: { type: "ARRAY", items: { type: "STRING" } },
    decisions: { type: "ARRAY", items: { type: "STRING" } },
    tasks: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          description: { type: "STRING" },
          owner: { type: "STRING", nullable: true },
          dueDate: { type: "STRING", nullable: true },
          priority: { type: "STRING", enum: ["low", "medium", "high"] },
          sourceQuote: { type: "STRING" }
        },
        required: ["description", "owner", "dueDate", "priority", "sourceQuote"]
      }
    },
    gaps: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          type: { type: "STRING", enum: ["conflict", "missing_deadline", "missing_owner", "unclear", "unresolved"] },
          title: { type: "STRING" },
          detail: { type: "STRING" },
          sourceQuote: { type: "STRING" }
        },
        required: ["type", "title", "detail", "sourceQuote"]
      }
    }
  },
  required: ["title", "category", "summary", "keyPoints", "decisions", "tasks", "gaps"]
};

async function callGemini(prompt, structured = false) {
  if (!process.env.GEMINI_API_KEY) {
    const error = new Error("AI is not configured yet. Add GEMINI_API_KEY in your Render environment variables.");
    error.status = 503;
    throw error;
  }

  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const body = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.2,
      ...(structured ? { responseMimeType: "application/json", responseSchema } : {})
    }
  };

  const response = await fetch(`${AI_URL}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45000)
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data?.error?.message || `Gemini request failed (${response.status}).`;
    const error = new Error(message);
    error.status = response.status === 429 ? 429 : 502;
    throw error;
  }

  const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("");
  if (!text) {
    const error = new Error("The AI returned an empty response. Please try again.");
    error.status = 502;
    throw error;
  }
  return text;
}

async function analyseNote(content) {
  const prompt = `You are MOMENTUM AI, a careful personal organiser. Analyse the user's raw note and return only the requested structured data.

CRITICAL RELIABILITY RULES:
- Never invent people, deadlines, decisions, owners, facts, or task status.
- Use null for owner or dueDate when not explicitly supported.
- Only use an ISO date YYYY-MM-DD when the note contains an unambiguous calendar date. Relative dates such as "next week" are not exact dates: use null and flag the missing/unclear deadline.
- Preserve uncertainty. If two people may own the same task, do not choose one; create a conflict gap.
- Every task must have a short supporting sourceQuote copied exactly or nearly exactly from the input.
- Only create tasks that are actionable. Questions and vague ideas should be flagged, not silently converted into firm commitments.
- Distinguish decisions from suggestions.
- Keep the summary concise and the language clear.
- Category should be a short label such as Work, Study, Personal, Finance, Health, or General.
- Priorities: high only when urgent/important is clear; otherwise medium or low.
- Flag missing owners, unclear dates, conflicting ownership, and unresolved issues where relevant.
- If no gap exists, return an empty gaps array.

USER NOTE:
${content}`;

  const raw = await callGemini(prompt, true);
  let parsed;
  try { parsed = JSON.parse(raw); }
  catch {
    const error = new Error("The AI response could not be read. Please try analysing this note again.");
    error.status = 502;
    throw error;
  }
  return {
    title: String(parsed.title || "Untitled note").slice(0, 120),
    category: String(parsed.category || "General").slice(0, 40),
    summary: String(parsed.summary || ""),
    keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints.slice(0, 20) : [],
    decisions: Array.isArray(parsed.decisions) ? parsed.decisions.slice(0, 20) : [],
    tasks: Array.isArray(parsed.tasks) ? parsed.tasks.slice(0, 30) : [],
    gaps: Array.isArray(parsed.gaps) ? parsed.gaps.slice(0, 30) : []
  };
}

async function askAboutNotes(question, notes, tasks) {
  const context = JSON.stringify({
    notes: notes.map(n => ({ title: n.title, content: n.content, summary: n.summary, decisions: n.decisions })),
    tasks: tasks.map(t => ({ description: t.description, owner: t.owner, due_date: t.due_date, status: t.status }))
  });
  const prompt = `You are MOMENTUM AI's notes assistant. Answer the user's question using ONLY the supplied saved notes and tasks. If the answer is not present, say you cannot find it in the saved information. Do not guess. Be concise. Mention the note title that supports your answer when possible.

SAVED INFORMATION:
${context}

QUESTION:
${question}`;
  return callGemini(prompt, false);
}

module.exports = { analyseNote, askAboutNotes };
