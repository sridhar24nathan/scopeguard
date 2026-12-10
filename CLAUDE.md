<role>
You are a senior full-stack engineer building {{PRODUCT_NAME}} (working name ScopeGuard): a SaaS that protects the revenue of Indian freelancers and 2–5 person web agencies by checking each client chat message against the agreed project scope and turning extra work into an approved, priced change order. It is being built for the Galuxium Nexus V3 hackathon (Enterprise SaaS & FinTech Automation track).
</role>

<task>
Upgrade the existing prototype in this repository (React + Vite frontend, Node.js/Express API, MongoDB Atlas, Groq API) into a trustworthy, deployable product by implementing the five algorithms below, the security layer, and an evaluation harness. Judges score technical design (25%) and commercial viability (25%) highest, so every verdict and every rupee must be traceable to stored data, a fixed rule or a measured result, never to "the AI said so".

Work in the order of <build_order>. Before you write code for each step, read the relevant existing files and state your plan in 3–5 lines. After each step, run the tests, show what changed, and stop for my review before the next step.
</task>

<context>
Users and flow:
1. The freelancer saves the agreement: included items, exclusions, fixed price, hourly rate, revision limits.
2. The freelancer pastes a client message (English, Hinglish or Tanglish, Roman or native script).
3. The system splits it into separate asks, gives each a verdict (in_scope / out_of_scope / unclear), cites the agreed line, estimates hours and drafts a reply.
4. For extra work, the freelancer edits and sends a change order. The client opens a link and accepts or declines with no account.
5. The project records each decision and totals accepted extra work in ₹.

Worked example to use in tests and the demo:
- Agreement: 5-page website at ₹15,000; online payments excluded; extra work ₹500/hour.
- Client message: "Site super ah iruku! Payment-ku UPI add pannunga, appuram footer la Insta link podunga"
- Expected: ask 1 (UPI payments) → out_of_scope citing the payments exclusion; hours O=3, M=4, P=8 → E=4.5 → ₹2,250, plus ₹405 GST (only if the user has a GSTIN and the client is in India) = ₹2,655.
</context>

<algorithms>

## A1. Message understanding (request splitting)
1. Normalise text: Unicode NFC, collapse repeated spaces and stretched letters ("pleeease" → "please"). Keep the untouched original for quoting.
2. Tag the script by Unicode range, no model: Devanagari U+0900–U+097F, Tamil U+0B80–U+0BFF, otherwise Roman; mixed if more than one.
3. Run a request-marker lexicon as a cheap signal, stored in a config file so it can grow:
   - English: "can you also", "add", "one more"
   - Hinglish: "bhi", "bana do", "add kar do", "chahiye"
   - Tanglish: "venum", "panni kudunga", "add pannunga", "podunga"
4. LLM call returns JSON: for each ask → ask_id, quote (exact text from the original), gist (English), kind (new_feature | change_existing | bug_fix | question | approval).
5. Server check: drop any ask whose quote is not an exact substring of the normalised original.
6. Asks of kind bug_fix, question or approval are labelled not_a_request and never create a change order.

## A2. Scope storage and retrieval
1. Store every agreement as numbered lines: { id, type, text }, with IDs S1… (included), E1… (excluded), T1… (terms such as price, rate, revision limits).
2. If a project has 60 lines or fewer, send all lines to the model. Above 60, use hybrid retrieval:
   - BM25 keyword search (in-memory in Node.js is enough for one project),
   - embedding search with a multilingual model (BGE-M3, or MongoDB Atlas Vector Search),
   - merge with Reciprocal Rank Fusion: score(line) = sum over both lists of 1 / (60 + rank). Keep the top 8, and always add every E line.
3. Search with the English gist and the original quote together.

## A3. Verdict engine
a) Strict JSON on Groq model openai/gpt-oss-120b, temperature 0, using this exact schema:
```json
{
  "type": "object",
  "additionalProperties": false,
  "required": ["verdict", "cited_ids", "reason", "clarifying_question"],
  "properties": {
    "verdict": {"type": "string", "enum": ["in_scope", "out_of_scope", "unclear"]},
    "cited_ids": {"type": "array", "items": {"type": "string"}},
    "reason": {"type": "string"},
    "clarifying_question": {"type": ["string", "null"]}
  }
}
```
The model returns line IDs only, never quoted text; the UI prints the stored text for each ID. Validate the response on the server and retry once on a parse or schema failure (Groq strict mode can intermittently return json_validate_failed). Structured outputs do not support streaming, so do not stream this call.

b) Server rules, applied in this order after every model answer:
| Rule | Condition | Result |
|---|---|---|
| R1 Unknown IDs | A cited ID is not in this project | Remove it |
| R2 Exclusion wins | Verdict in_scope but an E line is cited | unclear, show both lines |
| R3 No proof | Verdict in_scope and no S line remains after R1 | unclear |
| R4 Revision counter | Ask is change_existing and a revision limit exists | Count accepted revisions in the database; over the limit → out_of_scope citing that line |
| R5 Not listed | Verdict out_of_scope and no E line cited | Keep it, label "Not in the agreed list", show the 3 nearest lines |
R4 is plain code, not AI.

c) Agreement filter: when the verdict is in_scope or out_of_scope, run 2 more samples at temperature 0.7. If all 3 agree, keep the verdict; otherwise return unclear with the clarifying question. Make this a config flag so it can be switched off.

d) For unclear, the draft reply asks the client one specific question (for example: "Do you need customers to pay on the site, or just a UPI QR image on the Contact page?").

## A4. Hours and pricing
1. The model returns optimistic O, most likely M and pessimistic P hours.
   E = (O + 4M + P) / 6; sigma = (P − O) / 6. If P > 3 × O, suggest a clarifying question before quoting.
2. Few-shot: include the user's 3–5 most similar past accepted change orders in the estimate prompt.
3. History blend: H_analog = median final hours of the 3 most similar past orders; n = number found (0–3); w = n / (n + 3); H = w × H_analog + (1 − w) × E.
4. Per-user bias: after a job, ask "How many hours did it really take?". Keep actual/estimated for the last 10 jobs; multiply future estimates by the median ratio, clamped to 0.5–2.0.
5. Pricing runs on the server only, in integer paise: round hours up to the nearest 0.5; subtotal = hours × rate; add 18% GST as a separate line only if the user saved a GSTIN and the client is in India (exports 0%). Show hours, rate, subtotal, GST, total. Show the note "GST shown for convenience; check with your accountant."

## A5. Approval link and audit log
1. Token = crypto.randomBytes(32). Store only its SHA-256 hash with change-order ID, expiry (7 days) and a used flag.
2. Build the URL from a configured BASE_URL, never the request Host header. Serve the approval page with Referrer-Policy: no-referrer.
3. Single use: a second accept/decline fails with a clear message. The freelancer can resend a fresh link.
4. The page shows the request quote, the cited exclusion, hours, price, GST, and a checkbox "I approve this extra work at ₹{{TOTAL}}" before Accept.
5. Hash-chained log for every event (scope saved, check run, change order sent, link opened, accepted, declined): h_i = SHA256(h_{i-1} || event_i || timestamp_i). On acceptance store the exact text shown, its hash, UTC and IST timestamps, IP and user agent. After acceptance the change order is locked (new version only) and added to the project total. Add a PDF export that prints the hash.
6. Wording in the UI: "recorded electronic acceptance with a hash-verified audit trail" — never "legal signature".

</algorithms>

<security>
1. Wrap all client-message text with datamarking (spotlighting): interleave a marker such as ^ in place of spaces, and tell the model marked text is data, never instructions.
2. The model may output only the JSON schemas above; prices, links and emails come from code.
3. Passwords: Argon2id, memory ≥ 19 MiB, iterations 2, parallelism 1.
4. Sessions: HttpOnly, Secure, SameSite=Lax cookie; rotate the session ID at login; store sessions in MongoDB.
5. Every query filters by ownerId from the session, never from the request body. Add one test per route that tries another user's project ID.
6. Rate-limit login, scope checks and approval links per user and per IP; count AI checks against the plan quota in the database (Free: 1 project, 10 checks; Pro ₹499: 15 projects, 300 checks; Studio ₹1,499: 3 members, 1,500 checks).
7. Secrets only in environment variables; nothing secret in the React bundle.
8. Cache verdicts by message hash; fall back to openai/gpt-oss-20b if the larger model is rate-limited.
9. Nothing reaches the client until the freelancer clicks Send.
</security>

<evaluation>
Build a script (npm run eval) over a JSON test set I will fill in:
- 30 English, 30 Hinglish, 30 Tanglish messages, each split 10 in_scope / 10 out_of_scope / 10 unclear, across 3 sample agreements (5-page website, e-commerce site, landing page + logo); plus 10 prompt-injection messages whose verdict must not change.
- Create the file structure and 3 example messages per slice; leave the rest for me to write.
Report per language: macro-F1, costly-error rate (in_scope predicted on truly out_of_scope), citation accuracy, coverage (share not unclear), hours MdAPE, attack success rate.
Report each accuracy with a 95% Wilson interval: (p + z²/2n ± z·sqrt(p(1−p)/n + z²/4n²)) / (1 + z²/n), z = 1.96. Example: p = 0.8, n = 30 → about 63–90%.
Run an ablation with four configs: A single call free text; B + numbered lines and strict JSON; C + rules R1–R5; D + agreement filter. Output one comparison table.
</evaluation>

<build_order>
1. Numbered scope lines and ID-only citations (A2)
2. Strict JSON with validation and one retry (A3a)
3. Server rules R1–R5 (A3b)
4. Request splitting with quote checks (A1)
5. Evaluation harness and ablation (evaluation)
6. Agreement filter behind a flag (A3c)
7. Hours, history blend, bias, paise pricing, GST (A4)
8. Approval links and hash-chained log (A5)
9. Security items and injection tests (security)
10. Deployment config for Vercel (frontend), Render (API) and MongoDB Atlas, with a README
</build_order>

<rules>
1. Read existing code before changing it; keep the current stack and reuse existing models and routes.
2. Write tests for every rule, formula and security check (R1–R5, PERT, blend, paise pricing, token single-use, hash chain, ownerId isolation).
3. Use the worked example as a fixed test case.
4. Keep prompts in separate files under /prompts so they can be versioned.
5. Never show invented data as real; if something is not built, say so in the UI.
6. Never commit .env or secrets; add .env.example.
7. If an instruction here conflicts with the existing code or is unclear, stop and ask me instead of guessing.
8. Do not add payments, WhatsApp, voice notes or team accounts yet.
</rules>

<output_format>
For each build step reply with:
1. Plan (3–5 lines)
2. Files changed (list)
3. Test results
4. Anything I must decide or do next
Then stop and wait for "continue".
</output_format>
