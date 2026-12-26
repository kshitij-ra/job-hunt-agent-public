# Documentation

`profile/` in this repo describes a fictional candidate. Once you fill in your
own details, keep your copy in a **private** repository
([how](run-on-your-pc.md#2-get-the-code)).

## Set it up
| Guide | What it covers |
|---|---|
| [../README.md](../README.md) | What it does, the demo, setup and daily use. Start here |
| [run-on-your-pc.md](run-on-your-pc.md) | Claude Code with your subscription, scheduling, the local dashboard, usage limits |
| [setup-google.md](setup-google.md) | The Sheet, the service account and Drive access (and an optional Gemini key) |
| [setup-actions.md](setup-actions.md) | Optional: run it on GitHub Actions, so your PC can be off |
| [deploy-dashboard.md](deploy-dashboard.md) | Optional: the dashboard on Vercel, with Google sign-in and your own domain |
| [govt-jobs.md](govt-jobs.md) | Government jobs: sources, eligibility rules, application kits, limits |

## Use it with helpers
| File | What it's for |
|---|---|
| [../prompts/gemini-task-search.md](../prompts/gemini-task-search.md) | Paste into Gemini: a daily search that returns a table you import |
| [../prompts/gemini-task-govt.md](../prompts/gemini-task-govt.md) | Paste into Gemini: find government notices and their official links |
| [../prompts/claude-chrome-apply.md](../prompts/claude-chrome-apply.md) | Paste into Claude in Chrome: fill application forms, asking before each submit |
| [../prompts/claude-chrome-govt-apply.md](../prompts/claude-chrome-govt-apply.md) | Paste into Claude in Chrome: assisted government applications |
| [../rubric.md](../rubric.md) | The scoring rubric, used word for word as the LLM's instructions |
| [../search-instructions.md](../search-instructions.md) | How anyone, or any agent, can add jobs to the Sheet by hand |

## Understand or change it
| Document | What's in it |
|---|---|
| [architecture.md](architecture.md) | The design and the reasons behind it, security, configuration, [known limitations](architecture.md#16-known-limitations) |
| [flows.md](flows.md) | Every flow step by step, with the code that runs it |
| [sheet-schema.md](sheet-schema.md) | Every Sheet tab and column (generated from `src/lib/schema.ts`) |
| [../CONTRIBUTING.md](../CONTRIBUTING.md) | Rules, code layout and recipes for common changes |
| [../test/e2e/README.md](../test/e2e/README.md) | Run everything against fake Google and a fake AI |
| [../CREDITS.md](../CREDITS.md) | Bundled assets and borrowed ideas, with licenses |

## Glossary
| Term | Meaning |
|---|---|
| **ATS** | Applicant tracking system (Greenhouse, Lever, Workday…). Also the "ATS check": how well a resume's text layer parses and covers JD keywords. |
| **Board / token** | A company's public job board on an ATS, and its id in the board's URL (e.g. `groww` on Greenhouse). |
| **JD** | Job description. |
| **Pre-rank** | A cheap 0–1 keyword relevance score that decides which jobs get an LLM call first. Not a fit score. |
| **Dimension scores** | The LLM's five 0–100 judgments (skills, experience, role fit, location/comp, growth). Code combines them into `ai_score`. |
| **Gap type** | `quick_learn` (hours to 2 days), `medium` (1–2 weeks), `hard` (degree or years of experience). |
| **Near-match** | A requirement you nearly meet (e.g. 10 months vs "1 year"). Doesn't block. |
| **`prep_first`** | A strong fit except for quick-learn gaps: learn first, then apply. |
| **Experience bank** | `profile/experience-bank.md`: everything you've done, as id'd entries. The only material tailoring may use. |
| **Facts** | `profile/facts.yaml`: employers, titles, dates, degrees, certifications. Rendered verbatim, never written by the LLM. |
| **Truth check** | The deterministic check that every resume claim traces to the cited experience-bank entries. P0 blocks; P1 is for review. |
| **Materials** | A job's tailored resume (PDF/DOCX), cover letter and screening answers. |
| **On-demand run** | `on-demand.yml`, started from the dashboard (`materials`, `render`, `rescore`). |
| **Liveness** | Whether a posting is still open (`live` / `closed` / `unknown`). |
| **Notice (govt)** | A government recruitment advertisement; one `govt_jobs` row. The official notice (usually a PDF) is the source of truth. |
| **Cut-off date** | The date a notice counts your age on; eligibility uses your exact age on that day. |
| **Relaxation** | Extra years on the upper age limit for a reserved category (OBC-NCL, SC, ST, PwBD, ex-servicemen). |
| **Application kit** | The Google Doc with everything needed to apply for one government notice. |
| **Pipeline-owned status** | `new`, `shortlisted`, `prep_first` or empty: the only statuses automated runs may change. |
