# MOMENTUM AI

**Your notes. Your decisions. Your next move.**

Momentum AI is a private, AI-powered organiser that turns unstructured notes into summaries, decisions, actionable tasks and clearly identified information gaps.

It is built as a single Render web service:
- Angular 17 frontend
- Node.js + Express backend
- Neon PostgreSQL database
- Google Gemini API for note analysis and grounded Q&A

## What it does

1. **Intelligent note understanding** — summarises rough notes and extracts key points.
2. **Action extraction** — identifies actionable work, possible owners, explicit dates and priorities.
3. **Intelligence Gap Detector** — flags conflicting ownership, missing owners, unclear deadlines and unresolved issues.
4. **Ask your notes** — answers questions using saved notes and tasks, and says when the information is not available.
5. **Action Centre** — tracks open, in-progress and completed tasks.
6. **Dashboard** — shows notes, outstanding actions, completed tasks and overdue tasks calculated from PostgreSQL.

The user reviews the AI analysis before saving it. Tasks retain a source quote to make the AI output easier to verify.

## Requirements

- Node.js 20 or newer
- npm
- A Neon PostgreSQL database
- A Google Gemini API key
- A Render account for deployment

## Run locally

1. Clone this repository.
2. Copy `.env.example` to `.env`.
3. Fill in `DATABASE_URL`, `GEMINI_API_KEY`, `APP_PASSWORD` and `SESSION_SECRET`.
4. Install and build:

```bash
npm install
npm run build
npm start
```

5. Open `http://localhost:10000`.

For local development without a password, leave `APP_PASSWORD` empty while `NODE_ENV` is not `production`. The AI and database still need their keys/connection string.

## Deploy to Render

This repository includes `render.yaml`.

1. Push the project to a public or private GitHub repository.
2. In Render, choose **New → Blueprint** and connect the repository, or create a Web Service manually.
3. Use:
   - Build command: `npm install && npm run build`
   - Start command: `npm start`
   - Runtime: Node
4. Add these environment variables in Render:
   - `DATABASE_URL` — Neon connection string (use the pooled connection string and keep SSL enabled).
   - `GEMINI_API_KEY` — key from Google AI Studio.
   - `APP_PASSWORD` — a strong password you choose for this private app.
   - `SESSION_SECRET` — random secret of at least 32 characters.
   - `GEMINI_MODEL` — `gemini-2.5-flash` (or another model available to your API key).
   - `NODE_ENV` — `production`.
5. Deploy. Render will build Angular and serve it from Express on the same service.
6. Visit the Render URL and sign in with your `APP_PASSWORD`.

The app automatically creates its PostgreSQL tables on first startup. No manual SQL import is needed.

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | Neon PostgreSQL connection |
| `GEMINI_API_KEY` | For AI features | Gemini API key |
| `APP_PASSWORD` | Yes in production | Private workspace password |
| `SESSION_SECRET` | Yes in production | Signs the secure login cookie |
| `GEMINI_MODEL` | No | Defaults to `gemini-2.5-flash` |
| `PORT` | No | Render supplies this automatically |
| `NODE_ENV` | Yes in production | Set to `production` |

**Never put API keys in Angular files or commit `.env` to GitHub.** The Gemini key is used only by the Express server.

## Test samples

See `test-samples/` for three deliberately different inputs:
- `01-university-project.txt` — ordinary planning notes.
- `02-ambiguous-business-meeting.txt` — conflicting ownership and vague dates.
- `03-messy-voice-transcript.txt` — repetition, incomplete sentences and informal speech.

For each sample, compare the output against the input. Check that:
- No person or date has been invented.
- Unclear assignments are flagged rather than guessed.
- Each task has a source quote.
- Suggestions are not incorrectly represented as decisions.
- Missing dates remain missing instead of becoming fabricated dates.

## Design and engineering decisions

- **Human review before persistence:** AI analysis is shown in a review screen. The user chooses whether to save it.
- **Structured AI output:** the backend requests JSON with a schema to reduce unpredictable output.
- **Evidence-aware tasks:** each task stores a source quote from the original note.
- **Uncertainty is preserved:** relative dates and unclear owners are not silently converted into facts.
- **Database-backed progress:** task status and dashboard statistics are stored/calculated using PostgreSQL.
- **Grounded Q&A:** the assistant receives saved notes and tasks and is instructed to answer only from that context.
- **Single Render service:** Express serves the compiled Angular app and its API, avoiding cross-origin setup for the normal deployment.

## How AI was used

AI was used as a development assistant for architecture brainstorming, code scaffolding, UI iteration, prompt design and debugging support. Generated code and prompts must be reviewed and tested before release. The application uses Gemini at runtime to analyse notes and answer questions.

## Known limitations

- This is a private, single-workspace MVP. It does not implement multi-user accounts or roles.
- AI output can be wrong. Review it before saving or acting on it.
- Exact dates are only saved when the source text contains an unambiguous calendar date. Relative expressions are flagged for clarification.
- Voice transcription is not built in. Paste a transcript from a transcription tool.
- The Ask Your Notes feature includes a bounded recent context window; it is not a full semantic search system.
- No automatic calendar or email integrations are included.
- Render free instances may sleep when idle, and their first request after sleeping can be slow. Use a persistent Neon database; do not rely on a Render instance's local filesystem for user data.

## Future improvements

- Semantic search and embeddings for larger note collections.
- Editable owners and deadlines from the review screen.
- Project workspaces and tags.
- CSV export and calendar integration.
- Voice-note upload and transcription.
- Automated test coverage and audit history.

## Security notes

- Use a long unique `APP_PASSWORD`.
- Use a random `SESSION_SECRET` of 32+ characters.
- Keep secrets in Render environment variables.
- Do not commit `.env`, API keys, or database credentials.
- The app uses an HTTP-only, same-site cookie for its private workspace session and rate-limits login attempts.
- Rotate credentials immediately if they are exposed.

## License

MIT. See `LICENSE`.
