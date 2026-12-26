<!--
  SAMPLE DATA — fictional. Replace with your real experience.

  EXPERIENCE BANK — everything you could ever put on a resume, in more detail
  than fits on one. Tailoring picks the most relevant entries per job.

  RULES (the truth-check relies on them):
  - One entry per project / achievement, under its employer heading
    (or under "## projects" for personal/college work).
  - Employer heading:  ## <employer-id> | <Employer name>   (id from facts.yaml)
  - Entry heading:     ### <id> | <short title>
    The id is permanent: <employer-id>.<slug>
  - `ownership:` says what YOU did and how much of it was yours. Strong verbs
    like "owned", "led", "designed", "drove" are only used on a resume when
    this line supports them. Be precise.
  - `metrics:` only real numbers you can defend in an interview.
  - `skills:` every tool/language/concept you actually used here.
  - `bullets:` raw material. Write them plainly; tailoring will sharpen them.
  - The dashboard's "mark skill learned" button appends to "## learned".
-->

## finlytics | Finlytics Solutions Pvt Ltd

### finlytics.recon-service | Payment reconciliation service
- ownership: designed and built the matching engine end to end; owned it in production (on-call for it); reviewed by my tech lead
- period: 2025-11 to 2026-04
- skills: Python, FastAPI, PostgreSQL, SQLAlchemy, Celery, Redis, Docker, REST APIs
- metrics: reconciles ~120,000 transactions per day; cut manual reconciliation effort from about 6 hours to 45 minutes per day for the ops team; 87% unit-test coverage
- bullets:
  - Designed and built a FastAPI + Celery service that matches bank settlement files against internal ledger entries.
  - Wrote the fuzzy-matching rules (amount tolerance, date windows, reference normalisation) that auto-match most transactions.
  - Added idempotent retries and a dead-letter queue so failed settlement files can be replayed safely.
  - Cut daily manual reconciliation from about 6 hours to 45 minutes for the operations team.

### finlytics.query-perf | PostgreSQL query performance work
- ownership: found and fixed the slow queries myself after an incident; proposed the indexing change to the team
- period: 2026-02 to 2026-03
- skills: PostgreSQL, SQL, EXPLAIN ANALYZE, indexing, Grafana
- metrics: p95 latency of the transactions API went from ~1.8 s to ~350 ms; 4 queries rewritten
- bullets:
  - Profiled the transactions API with EXPLAIN ANALYZE and Grafana dashboards after a latency incident.
  - Added composite and partial indexes and rewrote 4 queries, bringing p95 latency from about 1.8 s to about 350 ms.

### finlytics.ci-pipeline | CI/CD pipeline for backend services
- ownership: built the GitHub Actions workflows for 3 services; the deploy step was owned by the DevOps engineer
- period: 2026-05 to 2026-06
- skills: GitHub Actions, Docker, pytest, AWS ECR, CI/CD
- metrics: build+test time from ~14 min to ~6 min; 3 services
- bullets:
  - Set up GitHub Actions pipelines (lint, pytest, Docker build, push to AWS ECR) for 3 backend services.
  - Introduced dependency caching and parallel test jobs, cutting pipeline time from about 14 to about 6 minutes.

### finlytics.webhooks | Partner webhook notifications
- ownership: contributed the retry/backoff and signature-verification parts; feature owned by a senior engineer
- period: 2026-07 to 2026-09
- skills: Python, FastAPI, HMAC, Redis, AWS SQS
- metrics: ""
- bullets:
  - Implemented HMAC signature verification and exponential-backoff retries for outbound partner webhooks using AWS SQS.

## cloudnest | CloudNest Labs

### cloudnest.dashboard | Internal monitoring dashboard
- ownership: built the frontend and the aggregation API as one of two interns, under a mentor
- period: 2025-01 to 2025-06
- skills: React, TypeScript, Node.js, Express, MongoDB, Chart.js
- metrics: used by 25+ support engineers; replaced 3 manual daily reports
- bullets:
  - Built a React + TypeScript dashboard showing server health and alert history for the support team.
  - Wrote Node.js/Express APIs that aggregate MongoDB metrics into hourly summaries.
  - Replaced 3 manually compiled daily reports; used by 25+ support engineers.

### cloudnest.lambda-cleanup | AWS cost clean-up scripts
- ownership: wrote the scripts alone; mentor approved the schedule
- period: 2025-04 to 2025-05
- skills: Python, AWS Lambda, boto3, AWS S3, EventBridge
- metrics: removed ~1.2 TB of stale S3 objects; ~18% lower monthly S3 bill
- bullets:
  - Wrote scheduled AWS Lambda functions (Python, boto3) to find and delete stale S3 objects and unattached EBS volumes.
  - Removed about 1.2 TB of stale data, lowering the monthly S3 bill by about 18%.

## projects | Personal and college projects

### projects.campus-connect | CampusConnect (final-year project)
- ownership: team of 4; I owned the backend and the deployment
- link: https://github.com/aarav-kulkarni-sample/campus-connect
- skills: Django, Django REST Framework, PostgreSQL, React, Docker, AWS EC2, Nginx
- metrics: used by ~600 students during the 2025 placement season
- bullets:
  - Built the Django REST backend (auth, notices, placement-drive registrations) for a college placement portal.
  - Deployed it on AWS EC2 behind Nginx with Docker Compose; used by about 600 students in the 2025 placement season.

### projects.url-shortener | Rate-limited URL shortener
- ownership: built alone
- link: https://github.com/aarav-kulkarni-sample/tiny-links
- skills: Go, Redis, Docker, REST APIs
- metrics: load-tested to ~2,000 requests per second on a laptop
- bullets:
  - Wrote a URL shortener in Go with Redis-backed token-bucket rate limiting.
  - Load-tested it with k6 to about 2,000 requests per second on a laptop.

### projects.dsa | Competitive programming
- ownership: individual
- link: https://leetcode.com/u/aarav-sample
- skills: Data Structures, Algorithms, C++, Java
- metrics: 450+ LeetCode problems solved; CodeChef 3-star
- bullets:
  - Solved 450+ LeetCode problems; 3-star rating on CodeChef.

## learned | Skills learned while job hunting
<!-- The dashboard appends entries here. Format:
### learned.<skill-slug> | <Skill>
- date_learned: YYYY-MM-DD
- evidence: what you built with it (link)
- skills: <Skill>
-->
