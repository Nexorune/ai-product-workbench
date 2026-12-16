/**
 * Where the product workflow stands, and what the user should do next.
 *
 * Three vocabularies exist in this app and none of them is visible to the user
 * on its own:
 *   1. roles   — 拆解 / 规划 / 开发 (who does the work; fixed per conversation)
 *   2. research — references + findings stored in `research/references.json`
 *   3. stages  — requirements … closeout, stored in `.product-manager`
 *
 * This module collapses 1+2 into one answer ("you are here, next is this") so
 * the conversation page and the home page can both show it without each
 * re-deriving the rules. Pure functions only: no React, no IPC, so the rules
 * are unit-testable.
 */
import type { ProductRecord, ResearchReference } from '@/common/types/project';

export type ProductRole = 'product-analyst' | 'product-manager' | 'product-developer';

/** `research` = nothing gathered yet; `closeout` = gathered but not signed off. */
export type ProductFlowStep = 'research' | 'closeout' | 'plan' | 'confirm' | 'develop';

export type ResearchSummary = {
  /** Total references under `research/references.json`. */
  references: number;
  /** References whose status is `completed` — the manual closeout signal. */
  completed: number;
  /** Findings the user marked `adopted`; these carry into planning. */
  adopted: number;
  /** Findings marked `candidate`; weaker than adopted, still handed over. */
  candidates: number;
};

export type ProductFlowState = {
  step: ProductFlowStep;
  /** Role that owns the next step, so the CTA can preselect it. */
  role: ProductRole;
  research: ResearchSummary;
  /** On `confirm`: which planning stage is waiting for the user's approval. */
  review?: 'requirements' | 'technical';
};

export type ProductRoleState = 'todo' | 'active' | 'done' | 'locked';

export function summarizeResearch(refs?: ResearchReference[]): ResearchSummary {
  const list = refs ?? [];
  let adopted = 0;
  let candidates = 0;
  for (const reference of list) {
    for (const finding of reference.findings ?? []) {
      if (finding.selection === 'adopted') adopted += 1;
      else if (finding.selection === 'candidate') candidates += 1;
    }
  }
  return {
    references: list.length,
    completed: list.filter((reference) => reference.status === 'completed').length,
    adopted,
    candidates,
  };
}

/**
 * Closeout is explicit, not inferred: the agent writes references as `partial`
 * and stops there, so a `completed` reference only exists after the user signs
 * off. A failed reference is settled too — closeout keeps it as `failed` and
 * the hand-off lists it as unusable — but at least one reference must have
 * been signed off, or nothing reaches planning.
 */
export function isResearchClosedOut(refs?: ResearchReference[]): boolean {
  const list = refs ?? [];
  return (
    list.some((reference) => reference.status === 'completed') &&
    list.every((reference) => reference.status === 'completed' || reference.status === 'failed')
  );
}

/** References still being researched; closing out over them would sign off unfinished work. */
export function closeoutBlockers(refs: ResearchReference[]): ResearchReference[] {
  return refs.filter((reference) => reference.status === 'pending' || reference.status === 'analyzing');
}

/**
 * References that change when the user closes out, already carrying the
 * `completed` status they will be saved with. Only `partial` qualifies: a
 * failed reference stays failed instead of being promoted into evidence.
 */
export function planCloseout(refs: ResearchReference[]): ResearchReference[] {
  const planned: ResearchReference[] = [];
  for (const reference of refs) {
    if (reference.status === 'partial') planned.push({ ...reference, status: 'completed' });
  }
  return planned;
}

function isConfirmed(record?: ProductRecord): boolean {
  return Boolean(record?.spec) && record?.confirmed_version === record?.version;
}

/** A planning stage the agent submitted and only the user can approve. */
function stageInReview(record?: ProductRecord): 'requirements' | 'technical' | undefined {
  const workflow = record?.workflow;
  const current = workflow?.current_stage;
  if (current !== 'requirements' && current !== 'technical') return undefined;
  return workflow?.stages?.[current]?.status === 'review' ? current : undefined;
}

/**
 * Research is optional input to planning, not a gate in front of it: once
 * planning has produced anything, the project's position is decided by the
 * planning record, and research state no longer moves it backwards.
 */
function planningStarted(record?: ProductRecord): boolean {
  if (record?.spec) return true;
  const workflow = record?.workflow;
  if (!workflow) return false;
  return workflow.current_stage !== 'requirements' || workflow.stages?.requirements?.status !== 'pending';
}

export function resolveProductFlow(record?: ProductRecord, refs?: ResearchReference[]): ProductFlowState {
  const research = summarizeResearch(refs);
  if (isConfirmed(record)) return { step: 'develop', role: 'product-developer', research };
  const review = stageInReview(record) ?? (record?.spec && !record.workflow ? 'technical' : undefined);
  if (review) return { step: 'confirm', role: 'product-manager', research, review };
  if (planningStarted(record)) return { step: 'plan', role: 'product-manager', research };
  if (research.references === 0) return { step: 'research', role: 'product-analyst', research };
  if (!isResearchClosedOut(refs)) return { step: 'closeout', role: 'product-analyst', research };
  return { step: 'plan', role: 'product-manager', research };
}

/** Per-role status dots on the home page, so the three step buttons carry state. */
export function resolveRoleStates(
  record?: ProductRecord,
  refs?: ResearchReference[]
): Record<ProductRole, ProductRoleState> {
  const research = summarizeResearch(refs);
  const closedOut = isResearchClosedOut(refs);
  const confirmed = isConfirmed(record);

  return {
    'product-analyst': closedOut ? 'done' : research.references > 0 ? 'active' : 'todo',
    'product-manager': confirmed ? 'done' : planningStarted(record) ? 'active' : 'todo',
    'product-developer': confirmed ? 'active' : 'locked',
  };
}

const findingHeading = (reference: ResearchReference, title: string) => `- [${reference.name}] ${title}`;

function section(title: string, lines: string[]): string {
  return lines.length ? `## ${title}\n\n${lines.join('\n')}\n` : '';
}

/**
 * `research/handoff.md` — the artefact planning reads, written at closeout and
 * rewritten whenever a closed-out store changes.
 *
 * It is a plain, deterministic summary of what the research *established*
 * (adopted), what is still open (candidate/deferred), what nobody has decided
 * yet, and what was ruled out, plus the report paths. Every finding of a usable
 * reference lands in exactly one section: planning cannot ask about what it
 * never sees.
 */
export function buildHandoffMarkdown(input: {
  workspace: string;
  title?: string;
  refs: ResearchReference[];
  at?: string;
}): string {
  const { workspace, title, refs, at } = input;
  const summary = summarizeResearch(refs);
  const segments = workspace.split(/[\\/]/).filter(Boolean);
  const project = title?.trim() || segments[segments.length - 1] || workspace;
  const adopted: string[] = [];
  const open: string[] = [];
  const undecided: string[] = [];
  const rejected: string[] = [];
  const failed = refs.filter((reference) => reference.status === 'failed');

  for (const reference of refs) {
    if (reference.status === 'failed') continue;
    for (const finding of reference.findings ?? []) {
      const block = [
        findingHeading(reference, finding.title),
        finding.detail ? `  ${finding.detail}` : '',
        finding.evidence.length ? `  证据：${finding.evidence.join(' · ')}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      if (finding.selection === 'adopted') adopted.push(block);
      else if (finding.selection === 'rejected') rejected.push(block);
      else if (finding.selection === 'candidate' || finding.selection === 'deferred') open.push(block);
      else undecided.push(block);
    }
  }

  const referenceLines = refs.map(
    (reference) =>
      `- ${reference.name}（${reference.kind}）· ${reference.target}${reference.report_path ? ` · 报告：${reference.report_path}` : ''}`
  );
  const questions = refs.filter((reference) => reference.question?.trim()).map((reference) => `- ${reference.question.trim()}`);

  const head = [
    `# 拆解交接 · ${project}`,
    `- 项目：${workspace}`,
    `- 更新时间：${at ?? new Date().toISOString()}`,
    `- 参考：${summary.references} 个（已收口 ${summary.completed} 个${failed.length ? `，拆解失败 ${failed.length} 个` : ''}）`,
    `- 发现：采纳 ${summary.adopted} 条 · 候选 ${summary.candidates} 条 · 还没定 ${undecided.length} 条`,
  ].join('\n');

  const body = [
    section('一、已采纳（进入规划）', adopted),
    section('二、候选 / 暂缓（需在规划里决定）', open),
    section('三、还没定（规划时先问我要不要）', undecided),
    section('四、已排除', rejected),
    section('五、参考与报告', referenceLines),
    section('六、待回答的问题', questions),
    section(
      '七、拆解失败（不作规划依据）',
      failed.map((reference) => `- ${reference.name} · ${reference.target}${reference.summary ? `：${reference.summary}` : ''}`)
    ),
  ]
    .filter(Boolean)
    .join('\n');

  const footer =
    '> 本文件由「收口拆解」生成，收口后每次修改选择都会重写，是规划阶段的输入；参考正文见 research/reports/。';

  return [head, body.trim(), footer].filter(Boolean).join('\n\n') + '\n';
}
