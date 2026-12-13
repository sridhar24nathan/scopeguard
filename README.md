# ScopeGuard

For Indian freelancers and small web agencies: check each client message against the agreed scope, send a priced change order, and keep a record the client accepted.
Abstract: [docs/ABSTRACT.md](docs/ABSTRACT.md). Research: [docs/RESEARCH.md](docs/RESEARCH.md). Specification: [docs/SPEC.md](docs/SPEC.md). Plan: [PLAN.md](PLAN.md).

**Status:** working MVP, not yet deployed. Paid plans are a waitlist; no payments are taken. AI accuracy is not yet measured on real messages.

## How a verdict is made
1. The agreement is stored as numbered lines: S (included), E (excluded), T (terms).
2. A message (English, Hinglish or Tanglish) is split into asks; an ask whose quote is not in the message is dropped.
3. The model returns a verdict and line IDs in a strict JSON schema. The app prints the stored text for each ID.
4. Plain-code rules R1–R5 run on every answer (`server/src/rules.js`).
5. A firm verdict must match two more samples, or it becomes "unclear".
6. Hours: PERT estimate, blended with similar past jobs and your own estimate-versus-actual record. Prices are computed in paise on the server; GST only with a GSTIN and a client in India.
7. The client accepts through a single-use link. The exact text, its hash, time, IP and browser go into a hash-chained log.

## Run locally
Needs Node 24.7 or newer, a MongoDB connection string (Atlas works) and a Groq API key.

```bash
cd server && npm install && cp .env.example .env   # fill in .env
npm run dev
```
```bash
cd web && npm install && npm run dev               # http://localhost:5173
```
Without `GROQ_API_KEY` the app runs, but checks return "AI is not configured".

## Tests
`npm test` in `server/`. The full-flow test is skipped unless `TEST_MONGODB_URI` is set; it uses a throwaway database name and a stand-in for the model, so it does not test AI quality.

## Measuring accuracy
`npm run eval` in `server/` compares: A free text, B numbered lines with strict JSON, C plus rules, D plus the agreement filter. It reports 95% intervals and writes `eval/results/report.md`.
`npm run eval -- --dry` lists what is missing from `eval/testset.json`. The cases shipped there were written by an AI assistant; do not quote their results as accuracy.

## Deploy (MongoDB Atlas, Render, Vercel)
1. **Atlas:** create a cluster and a database user with read/write access. Under Network Access, allow Render's outbound addresses (shown on the service's Connect menu).
2. **Render:** New → Blueprint, pick this repository (`render.yaml`). Enter `MONGODB_URI`, `GROQ_API_KEY` and `BASE_URL` (the Vercel address).
3. **Vercel:** import the repository with root directory `web`. First put your Render address in `web/vercel.json`.
4. Open `/api/health` on the Vercel address: `database` and `ai` should be `true`.
5. Check the client IP recorded on a test acceptance. If it shows a proxy address, adjust `TRUST_PROXY`.

## Declared open-source libraries
Express, Mongoose, bcryptjs (only to read old password hashes), cookie-parser, Helmet, express-rate-limit, Zod, React, React Router, Vite, Instrument Serif (Fontsource).
Built with help from an AI coding assistant.

## Also in the app: from agreement to payment
Agreement draft from a pasted chat, client confirmation, delivery and objection, a record of payments received, due date and interest estimate, and a printable proof file.

## Known limits
- No password reset, email verification, team accounts, online payments or automatic reminders. The Studio plan is listed but not available.
- Agreements over 60 lines use keyword search only; meaning-based search is not built.
- An accepted change order is locked. For a changed scope, paste a new message; versioning of one order is not built.
- The agreement page (`/client/...`) uses a long-lived link and identifies the client only by that link.
- A recorded electronic acceptance with a hash-verified audit trail is not a legal signature or certificate. Dates, interest and GST are estimates, not legal or tax advice.
