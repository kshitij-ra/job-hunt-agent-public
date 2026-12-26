import { GraduationCap } from "lucide-react";
import type { Metadata } from "next";
import { SkillCard } from "@/components/skills/skill-card";
import { ButtonLink } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { getJobs, getSkills } from "@/lib/dashboard/data";
import { onDemandConfigured } from "@/lib/runner";
import type { Row } from "@/lib/schema";
import { withParams } from "@/lib/ui/filters";
import { plural } from "@/lib/ui/format";

export const metadata: Metadata = { title: "Skills" };

const VIEWS = [
  { value: "to_learn", label: "To learn" },
  { value: "learning", label: "Learning" },
  { value: "learned", label: "Learned" },
  { value: "all", label: "All" },
] as const;
type View = (typeof VIEWS)[number]["value"];

type Search = { msg?: string; field?: string; show?: string; view?: string; skill?: string };

export default async function Skills({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const [skills, jobs] = await Promise.all([getSkills(), getJobs()]);
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const view: View = VIEWS.find((v) => v.value === sp.view)?.value ?? "to_learn";
  const hard = sp.show === "all";
  const statusOf = (r: Row) => r.status || "to_learn";
  // Hard gaps you haven't started on are hidden unless asked for; one you are learning always shows.
  const pool = skills.filter((skill) => hard || skill.gap_type !== "hard" || statusOf(skill) !== "to_learn");
  const inView = (v: View) => pool.filter((skill) => v === "all" || statusOf(skill) === v);
  const visible = inView(view);
  const hiddenHard = skills.filter((skill) => skill.gap_type === "hard" && statusOf(skill) === "to_learn").length;

  const params = { view: view === "to_learn" ? undefined : view, show: hard ? "all" : undefined };
  const onDemand = onDemandConfigured();

  return (
    <div className="space-y-6">
      {sp.msg && (
        <noscript>
          <Callout role="status">{sp.msg}</Callout>
        </noscript>
      )}
      <PageHeader title="Skills to learn" description="Skills your matching jobs ask for, ranked by how many jobs each one would unlock. Mark one as learned, and those jobs are scored again." />

      {!onDemand && (
        <Callout tone="info" title="On-demand runs aren't set up here">
          Marking a skill as learned still saves it. You then add it to profile/experience-bank.md yourself and run <code className="font-mono wrap-anywhere">npm run score -- --ids …</code> on your PC; the message after saving has the
          exact command.
        </Callout>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          label="Skill views"
          items={VIEWS.map((v) => ({ label: v.label, count: inView(v.value).length, active: v.value === view, href: withParams("/skills", params, { view: v.value === "to_learn" ? undefined : v.value }) }))}
        />
        {hiddenHard > 0 && (view === "to_learn" || view === "all") && (
          <ButtonLink variant="ghost" href={withParams("/skills", params, { show: hard ? undefined : "all" })}>
            {hard ? "Hide hard gaps" : `Include ${plural(hiddenHard, "hard gap")}`}
          </ButtonLink>
        )}
      </div>

      {visible.length ? (
        <ul className="space-y-3">
          {visible.map((s) => (
            <SkillCard
              key={s.skill}
              s={s}
              jobs={s.job_ids.split(",").map((id) => byId.get(id.trim())).filter((j) => j !== undefined)}
              onDemand={onDemand}
              // The skill's name comes back with an error, so the message lands on the right card.
              back={withParams("/skills", params, { skill: s.skill })}
              error={sp.field === "evidence" && sp.skill === s.skill ? sp.msg : undefined}
            />
          ))}
        </ul>
      ) : (
        <Card inset>
          {skills.length ? (
            <EmptyState icon={GraduationCap} title={view === "learning" ? "You aren't learning anything yet." : view === "learned" ? "No learned skills yet." : "Nothing left to learn."}>
              {view === "learning"
                ? "Choose “Start learning” on a skill to keep track of it here."
                : view === "learned"
                  ? "Skills you mark as learned are kept here, with what you built."
                  : "New gaps appear after the next daily run."}
            </EmptyState>
          ) : (
            <EmptyState icon={GraduationCap} title="No skill gaps yet.">
              They appear once jobs are scored.
            </EmptyState>
          )}
        </Card>
      )}
    </div>
  );
}
