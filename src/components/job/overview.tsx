import { setMyScore } from "@/app/actions";
import { CtcLine, CtcSources } from "@/components/ctc";
import { GapBadge } from "@/components/ui/badge";
import { Card, CardFooter, CardHeader } from "@/components/ui/card";
import { DateText } from "@/components/ui/date-text";
import { DescriptionList } from "@/components/ui/description-list";
import { ExtLink } from "@/components/ui/ext-link";
import { Field, Input } from "@/components/ui/field";
import { Meter } from "@/components/ui/meter";
import { SubmitButton } from "@/components/ui/submit-button";
import type { Config } from "@/lib/config";
import { ctcView } from "@/lib/ctc";
import type { Row } from "@/lib/schema";
import { parseMissingSkills } from "@/lib/scoring";
import { parseBreakdown } from "@/lib/ui/job-page";
import { confidenceLabel, dimensionLabel, foundByLabel, sourceLabel } from "@/lib/ui/labels";
import { humanize } from "@/lib/ui/status";

/** The Overview tab: why the job scored what it did, the facts, and your own score. */
export function JobOverview({ row, cfg, back, scoreError }: { row: Row; cfg: Config; back: string; scoreError?: string }) {
  const weights = cfg.scoring.weights as Record<string, number>;
  const breakdown = parseBreakdown(row.score_breakdown);
  const gaps = parseMissingSkills(row.missing_skills);
  const scored = !!row.ai_score;
  const target = cfg.preferences.min_ctc_lpa;
  const ctc = ctcView(row, target);
  const atsName = humanize(row.ats_type);

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Card>
        <CardHeader title="Why this score" />
        <div className="space-y-5">
          {(row.reasons || !scored) && <p className="max-w-prose text-body wrap-break-word">{row.reasons || "This job hasn't been scored yet."}</p>}
          {breakdown.length > 0 && (
            <div className="space-y-3">
              {breakdown.map((d) => (
                <Meter key={d.key} label={dimensionLabel(d.key)} value={d.value} weight={weights[d.key] === undefined ? undefined : Math.round(weights[d.key] * 100)} />
              ))}
            </div>
          )}
          <DescriptionList
            items={[
              { term: "Why apply", value: row.why_apply },
              { term: "Matched skills", value: row.matched_skills },
              {
                term: "Skill gaps",
                value: gaps.length > 0 && (
                  <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
                    {gaps.map((g) => (
                      <li key={g.skill} className="inline-flex min-w-0 flex-wrap items-center gap-1.5">
                        <span className="min-w-0 wrap-break-word">{g.skill}</span>
                        <GapBadge type={g.gap_type} />
                      </li>
                    ))}
                  </ul>
                ),
                emptyText: scored ? "No gaps found" : undefined,
              },
              { term: "Near-matches", value: row.near_matches },
              { term: "Red flags", value: row.red_flags, emptyText: scored ? "None found" : undefined },
              { term: "Salary and location fit", value: row.salary_location_fit },
              { term: "Reason for excluding", value: row.excluded_reason },
              { term: "Prep plan", value: row.learning_plan_link && <ExtLink href={row.learning_plan_link}>Open learning plan</ExtLink> },
            ]}
          />
        </div>
        {scored && (
          <CardFooter>
            Scored by {row.scored_by || "an unknown model"}
            {row.rubric_version && ` · rubric ${row.rubric_version}`}
          </CardFooter>
        )}
      </Card>

      <div className="grid min-w-0 gap-4">
        <Card>
          <CardHeader title="Facts" />
          <DescriptionList
            layout="inline"
            items={[
              { term: "Source", value: sourceLabel(row.source) },
              { term: "Application system", value: atsName !== sourceLabel(row.source) && atsName },
              {
                term: "Found",
                value: row.date_found && (
                  <>
                    <DateText value={row.date_found} />
                    {row.found_by && ` · ${foundByLabel(row.found_by)}`}
                  </>
                ),
              },
              { term: "Posted", value: row.posted_date && <DateText value={row.posted_date} /> },
              { term: "Closes", value: row.deadline && <DateText value={row.deadline} format="date" /> },
              { term: "Confidence", value: row.confidence && confidenceLabel(row.confidence).replace(/ confidence$/, "") },
              { term: "Salary in the posting", value: row.salary },
              {
                term: "CTC",
                value: (ctc || row.ctc_basis === "none") && (
                  <>
                    {ctc ? <CtcLine ctc={ctc} target={target} detail /> : <p>No estimate found{row.ctc_source && ` (${row.ctc_source})`}</p>}
                    {ctc?.basis === "estimate" && <CtcSources source={row.ctc_source} />}
                    <p className="mt-1 text-small text-fg-subtle">For your information only. It doesn&apos;t change the score and never goes into your resume, letter or answers.</p>
                  </>
                ),
              },
              { term: "Applied", value: row.applied_date && <DateText value={row.applied_date} format="date" /> },
              { term: "Follow up", value: row.status === "applied" && row.follow_up_date && <DateText value={row.follow_up_date} format="date" /> },
              { term: "Heard back", value: row.response_date && <DateText value={row.response_date} format="date" /> },
            ]}
          />
        </Card>
        <Card>
          <CardHeader title="Your score" description="It replaces the AI's score everywhere." />
          <form action={setMyScore} className="flex flex-wrap items-start gap-2">
            <input type="hidden" name="id" value={row.id} />
            <input type="hidden" name="back" value={back} />
            <Field
              label="Score, 0 to 100"
              labelHidden
              error={scoreError}
              hint={row.ai_score ? `The AI scored it ${row.ai_score}. Leave this empty to use that.` : "The AI hasn't scored it yet."}
              className="min-w-0 flex-1 basis-40"
            >
              <Input key={row.my_score} name="my_score" defaultValue={row.my_score} inputMode="numeric" autoComplete="off" autoFocus={!!scoreError} />
            </Field>
            <SubmitButton>Save score</SubmitButton>
          </form>
        </Card>
      </div>
    </div>
  );
}
