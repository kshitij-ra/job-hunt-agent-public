# Credits

## Bundled third-party files
- **Lato** font (`templates/fonts/Lato-*.ttf`) by Łukasz Dziedzic,
  under the SIL Open Font License 1.1 (`templates/fonts/OFL.txt`). Source:
  google/fonts.
- **Crimson Text** font (`templates/fonts/CrimsonText-*.ttf`) by The Crimson
  Text Project Authors, under the SIL Open Font License 1.1
  (`templates/fonts/OFL-CrimsonText.txt`). Source: google/fonts. Used by the
  `campus` resume template.
- **Instrument Serif** (The Instrument Serif Project Authors), **Source Serif
  4** (Adobe) and **JetBrains Mono** (The JetBrains Mono Project Authors)
  fonts in `templates/resume-hybrid/fonts/`, each under the SIL Open Font
  License 1.1 (`OFL-*.txt` next to them). Source: google/fonts. Used by the
  `hybrid` resume template.

## Dependencies for resume printing
Installed as npm packages (not copied).
- **playwright-core** (Microsoft), Apache-2.0: drives the browser that prints
  the hybrid resume. Also used by the UI checks.
- **@sparticuz/chromium**, MIT: Chromium built for serverless hosts, used only
  on Vercel.

## Dependencies chosen for the dashboard
Installed as npm packages (not copied). All are permissively licensed.

- **Geist** font (`geist`, Vercel), SIL Open Font License 1.1.
- **Base UI** (`@base-ui/react`, formerly `@base-ui-components/react`), MIT.
- **Sonner**, MIT. **cmdk**, MIT. **next-themes**, MIT. **recharts**, MIT.
- **clsx**, MIT. **class-variance-authority**, Apache-2.0.
- **lucide-react**, ISC.
- **axe-core** (dev, accessibility checks), MPL-2.0. Used unmodified as a
  test tool; none of its code is copied or shipped.
- **playwright-core** (screenshots and axe runs; now a runtime dependency, see above), Apache-2.0.

The motion and mobile rules follow
[emilkowalski/skills](https://github.com/emilkowalski/skills) (MIT): ideas
only, no code copied. The library picks follow his recommended list.

## Ideas borrowed (no code copied)
- **santifer/career-ops (MIT):**
  - two-pass requirements with importance and evidence tiers, and the gate that
    stops an inferred requirement from being critical
  - the deterministic fact gate for generated CVs
  - keyword coverage on the rendered document
  - ATS layout rules and posting-legitimacy signals
  - follow-up cadence
- **MadsLorentzen/ai-job-search (MIT):**
  - the drafter → reviewer split
  - ATS checks on the PDF text layer
  - relevance-weighted cutting to fit the page limit
  - treating job postings as untrusted input
  - the interview-backtrack test for framing
- **gsync/jobsync (MIT):** the IDF-weighted lexical pre-rank before LLM
  matching, and passing today's date to the model for tenure reasoning.
- **DeibyGS/applyr (MIT):**
  - the weighted score computed in code
  - knockouts kept separate from the score
  - the fact-checker issue taxonomy
  - de-duplication that keeps seniority
- **job-forge (MIT):** verifying the model's score arithmetic in code, and one
  application per company at a time.
- **AkbarDevop/ai-job-agent (MIT):** the answer-bank structure (including
  scope-aware sponsorship answers), and logging CAPTCHAs honestly as blocked.

## Libraries called, not copied
- **JobSpy** (`python-jobspy`, speedyapply/JobSpy), MIT. Installed with pip
  (pinned in `scripts/requirements-jobspy.txt`) and run as a separate Python
  process: `scripts/jobspy_run.py` is our own wrapper around its
  `scrape_jobs`, and `src/lib/sources/jobspy.ts` reads its JSON Lines. No
  JobSpy code is copied into this repo.

## Test fixtures
`test/fixtures/` holds trimmed captures of public job pages and API responses,
used only to test the parsers. That content belongs to its publishers and isn't
covered by this repo's MIT license.
