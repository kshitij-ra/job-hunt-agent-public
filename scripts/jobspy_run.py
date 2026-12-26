"""Run one JobSpy search and print one JSON object per job (JSON Lines) on stdout.

Our own wrapper around JobSpy (python-jobspy, MIT, github.com/speedyapply/JobSpy).
The `jobspy` CLI that ships with 1.4.1 has no `google` board and no
`--google-search-term`, so the pipeline (src/lib/sources/jobspy.ts) runs this
as a subprocess for every site. No JobSpy code is copied into this repo.

Usage:
  python scripts/jobspy_run.py --site linkedin --search-term "AI engineer" \
      --location India --results-wanted 5 [--country-indeed india] \
      [--hours-old 72] [--fetch-description] [--is-remote] \
      [--google-search-term "..."]

Output: the jobs on stdout (written when JobSpy returns: it scrapes a whole
search before answering). Board errors and warnings JobSpy reports go to
stderr as "jobspy error: <site>: <message>" / "jobspy warning: ...".

Exit codes: 0 = the board answered (also with no jobs), 1 = the board failed
(message on stderr; any jobs it found before failing are still printed),
2 = usage error, 3 = jobspy is not installed. Fields the board did not give
are left out.
"""
import argparse
import json
import math
import sys
import warnings


def clean(value):
    if value is None:
        return None
    if isinstance(value, float) and math.isnan(value):
        return None
    if hasattr(value, "isoformat"):
        return value.isoformat()
    if isinstance(value, (list, tuple)):
        return [clean(v) for v in value]
    if isinstance(value, (str, int, float, bool)):
        return value
    return str(value)


def main() -> int:
    p = argparse.ArgumentParser(description="One JobSpy search as JSON Lines.")
    p.add_argument("--site", required=True)
    p.add_argument("--search-term", default=None)
    p.add_argument("--google-search-term", default=None)
    p.add_argument("--location", default=None)
    p.add_argument("--country-indeed", default="india")
    p.add_argument("--results-wanted", type=int, default=5)
    p.add_argument("--hours-old", type=int, default=None)
    p.add_argument("--is-remote", action="store_true")
    # One page request per job on LinkedIn and Naukri (Indeed has it already).
    p.add_argument("--fetch-description", action="store_true")
    args = p.parse_args()

    try:
        from jobspy import scrape_jobs
    except ImportError as e:
        print(f"jobspy is not installed: {e}", file=sys.stderr)
        return 3
    warnings.simplefilter("ignore", DeprecationWarning)
    try:
        df = scrape_jobs(
            site_name=[args.site],
            search_term=args.search_term,
            google_search_term=args.google_search_term,
            location=args.location,
            country_indeed=args.country_indeed,
            results_wanted=args.results_wanted,
            hours_old=args.hours_old,
            is_remote=args.is_remote,
            fetch_description=args.fetch_description,
            verbose=0,
        )
    except Exception as e:  # one board failing is reported, not raised
        print(f"jobspy error: {args.site}: {type(e).__name__}: {e}", file=sys.stderr)
        return 1
    for row in df.to_dict(orient="records"):
        out = {k: clean(v) for k, v in row.items()}
        print(json.dumps({k: v for k, v in out.items() if v is not None}, ensure_ascii=False))
    sys.stdout.flush()
    attrs = getattr(df, "attrs", {}) or {}
    for site, items in (attrs.get("warnings") or {}).items():
        for w in items:
            print(f"jobspy warning: {site}: {w}", file=sys.stderr)
    errors = attrs.get("errors") or {}
    for site, msg in errors.items():
        print(f"jobspy error: {site}: {msg}", file=sys.stderr)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
