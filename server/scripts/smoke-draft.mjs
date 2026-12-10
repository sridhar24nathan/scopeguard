// Shows one real AI draft from a made-up chat. node --env-file=.env scripts/smoke-draft.mjs
import { createGroqDrafter, cleanDraft } from '../src/ai.js';
const chat = `Client: Bro 5 page website venum, evlo aagum? Naan Kumar, Kumar Sweets.
Me: 15000 bro. Contact form irukum. Payment gateway and logo illa.
Client: ok final. Delivery aprom 10 days la pay panren.
Me: done`;
const draft = createGroqDrafter({ apiKey: process.env.GROQ_API_KEY, model: process.env.GROQ_MODEL });
console.log(cleanDraft(await draft({ chat })));
