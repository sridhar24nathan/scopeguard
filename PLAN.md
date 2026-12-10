# ScopeGuard: one-page plan (Galuxium Nexus V3, Enterprise SaaS & FinTech Automation track)

**One line:** Paste a client's message and ScopeGuard says whether it is inside the agreed scope, then drafts the change order.

## Target customer
Freelance developers and designers, and agencies of 2 to 5 people, who work on fixed-price projects. We start with student and early-career freelancers in India, because we can reach them.

## Problem
Extra requests arrive casually in chat ("can you also add..."). Checking them against the agreed scope is tedious and saying no is awkward, so the work is often done for free.
*This is a hypothesis. It needs 5 freelancer interviews before it appears in the pitch as fact.*

## Final decision (10 Dec 2026)
**Track 3, ScopeGuard.** The dependency-checker idea (track 4) was dropped: a search found several free tools already doing it.

ScopeGuard also has competitors (search results name Scope Creep Defender, FreelancerGuard and ScopeAuditor; not yet tried). It must differ in these ways, all still to be validated:
- Reads Indian client chat, including Hinglish and Tanglish.
- Every verdict quotes the scope line it relies on, with accuracy measured on a test set we publish.
- The client approves the priced change order from a link.
- Rupee pricing for students and small teams.

## MVP features
1. Sign up and log in.
2. Create a project: client, scope items, exclusions, price, hourly rate.
3. **AI scope check:** paste a client message and get a verdict (in scope, out of scope, unclear), the scope line it relies on, and an hours estimate the user can edit.
4. **Change order:** an editable draft with price and a share link where the client can accept or decline.
5. History per project, with a total of accepted extra charges taken only from real records.
6. Pricing page and enforced plan limits.

Not in the MVP: team seats, chat or email integrations, invoicing, live payments.

## Pricing (to be tested in interviews)
| Plan | Price | Limits |
|---|---|---|
| Free | ₹0 | 1 project, 10 checks a month |
| Pro | ₹499 a month | 15 projects, 300 checks a month |
| Studio (marked "coming soon") | ₹1,499 a month | 3 seats, 1,500 checks a month |

Checkout uses Razorpay **test mode**, labelled as such on screen. If a test account is not available, the button joins a waitlist.

## Architecture
```
React (Vite) on Vercel --/api rewrite--> Express on Render --> MongoDB Atlas
                                              |
                                              +--> Groq LLM API (JSON output)
```
- **Auth:** hashed passwords and a JWT in an httpOnly cookie. The rewrite keeps the cookie on one origin.
- **Data:** `users`, `projects`, `checks`, `changeOrders`. Every query is filtered by owner.
- **AI guardrails:** the server validates the model's JSON and rejects any cited scope line that does not exist. Client text is treated as data, not instructions. Requests are rate limited and counted against the plan.
- **Secrets:** environment variables only. `.env` is ignored by git, `.env.example` is committed.

## Defensibility (stated honestly)
The AI call alone is easy to copy. The value is the workflow and each customer's record of scopes, decisions and accepted prices, which can improve estimates over time.

## Competition fit
| Stage | Closes (IST) | Needed |
|---|---|---|
| Round 1 | 28 Feb 2027 | PDF blueprint deck, team lead GitHub and LinkedIn URLs |
| Round 2 (if shortlisted) | 14 Jul 2027 | Live URL, public GitHub repo, 3-minute demo video |

Public judging weights: commercial 25, technical 25, product polish 20, innovation 20, pitch 10.
Rules: core work must be built inside the competition window, and boilerplates and libraries must be declared. Team members must join the organiser's Discord and follow its LinkedIn page.

## Road to Round 1
| By | Done |
|---|---|
| 24 Dec 2026 | 10 freelancer interviews; try the 3 competitors; register and join Discord and LinkedIn |
| 10 Jan 2027 | Working prototype of the AI scope check; 50-message test set with measured accuracy |
| 31 Jan 2027 | Blueprint deck drafted; pricing checked against interviews |
| 14 Feb 2027 | Feedback from a mentor and 3 users applied |
| 21 Feb 2027 | Submit, one week before the deadline |

**Stop rule:** if most interviewees do not lose money to extra requests, change the idea before building more.


## 10 December 2026: wider scope
Scope checking alone has many competitors, so the product now covers agreement to payment (see docs/RESEARCH.md).
Next: run the full test on the database, try every new screen, ask a lawyer or MSME helpdesk about the payment rules, get real users. Winning cannot be guaranteed.
