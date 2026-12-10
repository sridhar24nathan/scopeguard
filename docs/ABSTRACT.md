# ScopeGuard: AI revenue protection for freelancers and small web agencies

**Track:** Enterprise SaaS & FinTech Automation

## Problem statement
Small web agencies and freelancers in India agree a fixed price, then receive extra requests in Hinglish or Tanglish chat. Without a quick way to check them against the agreed scope, that work can easily be done for free.

## Abstract
ScopeGuard is a web application that helps fixed-price service providers notice and bill extra work. The user records a project's agreed scope, exclusions and hourly rate. When a client sends a new request, the user pastes it in. A large language model judges whether it is in scope, out of scope or unclear, points to the agreed line it relied on, estimates the effort and drafts a reply. For extra work, the user turns the result into a priced change order, edits it and shares a link on which the client accepts or declines. The server checks every cited line against the stored scope, and calculates price from the user's own rate, so the model cannot invent either. The aim is to replace an awkward, informal conversation with a clear written record. Customer need and AI accuracy are still to be validated through interviews and a published test set.

## Proposed solution
1. **Capture** the agreed scope once per project.
2. **Check** each client message against it.
3. **Explain** the verdict with the exact line cited.
4. **Price** the extra work: estimated hours (editable) multiplied by the user's rate.
5. **Approve** through a share link before work starts.
6. **Record** every check and decision.

## Tech stack
| Layer | Choice |
|---|---|
| Web app | React with Vite, React Router; hosted on Vercel |
| API | Node.js with Express; hosted on Render |
| Database | MongoDB Atlas with Mongoose |
| AI | Groq API, `openai/gpt-oss-120b`, strict JSON schema output |
| Auth | bcrypt password hashes, JWT in an httpOnly cookie |
| Safety | Zod input validation, Helmet headers, rate limits, plan quotas |

## Architecture
```
Browser --> React on Vercel --/api rewrite--> Express on Render --> MongoDB Atlas
                                                    |
                                                    +--> Groq API
```

## Business model
| Plan | Price | Limits | Status |
|---|---|---|---|
| Free | ₹0 | 1 project, 10 checks a month | In the MVP |
| Pro | ₹499 a month | 15 projects, 300 checks a month | Waitlist, payments not live |
| Studio | ₹1,499 a month | 3 seats, 1,500 checks a month | Coming soon |

Prices are assumptions to be tested in interviews.
