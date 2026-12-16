import { describe, expect, it } from 'vitest';
import type { ProductRecord, ResearchReference } from '@/common/types/project';
import {
  buildHandoffMarkdown,
  closeoutBlockers,
  isResearchClosedOut,
  planCloseout,
  resolveProductFlow,
  resolveRoleStates,
  summarizeResearch,
} from '@/renderer/pages/guid/ProductWorkbench/productFlowState';

const ref = (overrides: Partial<ResearchReference> = {}): ResearchReference => ({
  id: 'ref-1',
  kind: 'website',
  name: 'ChatGPT',
  target: 'https://chatgpt.com',
  question: '别人怎么解决留存？',
  status: 'partial',
  summary: '总结',
  findings: [],
  ...overrides,
});

const finding = (id: string, selection: 'none' | 'candidate' | 'adopted' | 'deferred' | 'rejected', title = id) => ({
  id,
  title,
  detail: `${title} 的细节`,
  confidence: 'observed' as const,
  evidence: ['https://example.com'],
  selection,
});

describe('summarizeResearch', () => {
  it('counts references, closed-out references and finding selections', () => {
    const summary = summarizeResearch([
      ref({ findings: [finding('f1', 'adopted'), finding('f2', 'candidate')] }),
      ref({ id: 'ref-2', status: 'completed', findings: [finding('f3', 'adopted'), finding('f4', 'rejected')] }),
    ]);
    expect(summary).toEqual({ references: 2, completed: 1, adopted: 2, candidates: 1 });
  });

  it('treats a missing store as empty rather than throwing', () => {
    expect(summarizeResearch(undefined)).toEqual({ references: 0, completed: 0, adopted: 0, candidates: 0 });
  });
});

describe('isResearchClosedOut', () => {
  it('is false before the user closes out — the agent leaves every reference partial', () => {
    expect(isResearchClosedOut([ref()])).toBe(false);
  });

  it('is false with no references at all', () => {
    expect(isResearchClosedOut([])).toBe(false);
    expect(isResearchClosedOut(undefined)).toBe(false);
  });

  it('is true only when every reference is completed', () => {
    expect(isResearchClosedOut([ref({ status: 'completed' })])).toBe(true);
    expect(isResearchClosedOut([ref({ status: 'completed' }), ref({ id: 'ref-2' })])).toBe(false);
  });

  it('counts a failed reference as settled, but never closes out on failures alone', () => {
    expect(isResearchClosedOut([ref({ status: 'completed' }), ref({ id: 'ref-2', status: 'failed' })])).toBe(true);
    expect(isResearchClosedOut([ref({ status: 'failed' })])).toBe(false);
  });
});

describe('closeoutBlockers', () => {
  it('lists references that are still pending or being analyzed', () => {
    const blockers = closeoutBlockers([
      ref({ id: 'a', status: 'pending' }),
      ref({ id: 'b', status: 'analyzing' }),
      ref({ id: 'c' }),
      ref({ id: 'd', status: 'failed' }),
    ]);
    expect(blockers.map((reference) => reference.id)).toEqual(['a', 'b']);
  });
});

describe('resolveProductFlow', () => {
  const spec = { prd: { path: 'a', sha256: 'b', content: 'c' }, acceptance: { path: 'd', sha256: 'e', content: 'f' } };

  it('asks for research when nothing has been gathered yet', () => {
    expect(resolveProductFlow(undefined, []).step).toBe('research');
  });

  it('asks for closeout while references are still partial', () => {
    const flow = resolveProductFlow(undefined, [ref()]);
    expect(flow.step).toBe('closeout');
    expect(flow.role).toBe('product-analyst');
  });

  it('moves to planning once research is closed out and no spec exists', () => {
    const flow = resolveProductFlow({ version: 1 } as ProductRecord, [ref({ status: 'completed' })]);
    expect(flow.step).toBe('plan');
    expect(flow.role).toBe('product-manager');
  });

  it('asks for confirmation when a legacy spec has not been confirmed for this version', () => {
    const flow = resolveProductFlow(
      { version: 2, confirmed_version: 1, spec } as ProductRecord,
      [ref({ status: 'completed' })]
    );
    expect(flow.step).toBe('confirm');
    expect(flow.review).toBe('technical');
  });

  const workflowRecord = (
    current: string,
    requirements: string,
    technical = 'pending',
    extra: Partial<ProductRecord> = {}
  ): ProductRecord =>
    ({
      version: 1,
      confirmed_version: null,
      workflow: {
        schema: 1,
        version: 1,
        revision: 1,
        current_stage: current,
        stages: {
          requirements: { status: requirements, attempt: 1, documents: {} },
          technical: { status: technical, attempt: 1, documents: {} },
        },
      },
      ...extra,
    }) as unknown as ProductRecord;

  it('sends the user to review once requirements are submitted, before any spec exists', () => {
    const flow = resolveProductFlow(workflowRecord('requirements', 'review'), [ref({ status: 'completed' })]);
    expect(flow).toMatchObject({ step: 'confirm', role: 'product-manager', review: 'requirements' });
  });

  it('sends the user to review when the technical stage is submitted', () => {
    const flow = resolveProductFlow(workflowRecord('technical', 'approved', 'review', { spec }), []);
    expect(flow).toMatchObject({ step: 'confirm', review: 'technical' });
  });

  it('keeps a technical stage that is still being written in planning, not review', () => {
    const flow = resolveProductFlow(workflowRecord('technical', 'approved', 'working', { spec }), []);
    expect(flow.step).toBe('plan');
  });

  it('does not demand research from a project that is already planning without it', () => {
    expect(resolveProductFlow(workflowRecord('requirements', 'working'), []).step).toBe('plan');
  });

  it('does not move a planning project back to closeout when a new reference is added', () => {
    const flow = resolveProductFlow(workflowRecord('requirements', 'working'), [
      ref({ status: 'completed' }),
      ref({ id: 'ref-2' }),
    ]);
    expect(flow.step).toBe('plan');
  });

  it('keeps development open without any research at all', () => {
    expect(resolveProductFlow({ version: 1, confirmed_version: 1, spec } as ProductRecord, []).step).toBe('develop');
  });

  it('opens development once the spec is confirmed at the current version', () => {
    const flow = resolveProductFlow(
      { version: 2, confirmed_version: 2, spec } as ProductRecord,
      [ref({ status: 'completed' })]
    );
    expect(flow.step).toBe('develop');
    expect(flow.role).toBe('product-developer');
  });
});

describe('resolveRoleStates', () => {
  it('leaves planning open before research is closed out, and locks only build', () => {
    expect(resolveRoleStates(undefined, [ref()])).toEqual({
      'product-analyst': 'active',
      'product-manager': 'todo',
      'product-developer': 'locked',
    });
  });

  it('marks the analyst done and unlocks planning after closeout', () => {
    expect(resolveRoleStates({ version: 1 } as ProductRecord, [ref({ status: 'completed' })])).toEqual({
      'product-analyst': 'done',
      'product-manager': 'todo',
      'product-developer': 'locked',
    });
  });

  it('keeps build locked until the spec is confirmed', () => {
    const spec = { prd: { path: 'a', sha256: 'b', content: 'c' }, acceptance: { path: 'd', sha256: 'e', content: 'f' } };
    expect(
      resolveRoleStates({ version: 1, confirmed_version: null, spec } as ProductRecord, [
        ref({ status: 'completed' }),
      ])
    ).toEqual({
      'product-analyst': 'done',
      'product-manager': 'active',
      'product-developer': 'locked',
    });

    expect(
      resolveRoleStates({ version: 1, confirmed_version: 1, spec } as ProductRecord, [ref({ status: 'completed' })])
    ).toEqual({
      'product-analyst': 'done',
      'product-manager': 'done',
      'product-developer': 'active',
    });
  });
});

describe('planCloseout', () => {
  it('only rewrites references that are still open, and always as completed', () => {
    const pending = ref({ id: 'a' });
    const done = ref({ id: 'b', status: 'completed' });
    const planned = planCloseout([pending, done]);
    expect(planned).toHaveLength(1);
    expect(planned[0]).toMatchObject({ id: 'a', status: 'completed' });
  });

  it('never promotes a failed reference to completed', () => {
    expect(planCloseout([ref({ id: 'a', status: 'failed' })])).toEqual([]);
  });

  it('leaves the input untouched', () => {
    const pending = ref({ id: 'a' });
    planCloseout([pending]);
    expect(pending.status).toBe('partial');
  });
});

describe('buildHandoffMarkdown', () => {
  const markdown = buildHandoffMarkdown({
    workspace: '/tmp/demo',
    title: '示例项目',
    at: '2026-11-02T00:00:00Z',
    refs: [
      ref({
        status: 'completed',
        report_path: 'research/reports/ref-1.md',
        findings: [
          finding('f1', 'adopted', '答案是自动保存'),
          finding('f2', 'candidate', '可能和导出有关'),
          finding('f3', 'rejected', '和主题色无关'),
        ],
      }),
    ],
  });

  it('puts adopted findings under the planning section', () => {
    const adopted = markdown.split('## 二、')[0];
    expect(adopted).toContain('## 一、已采纳（进入规划）');
    expect(adopted).toContain('答案是自动保存');
    expect(adopted).not.toContain('可能和导出有关');
  });

  it('keeps candidate and rejected findings out of the adopted section', () => {
    expect(markdown).toContain('## 二、候选 / 暂缓（需在规划里决定）');
    expect(markdown).toContain('可能和导出有关');
    expect(markdown).toContain('## 四、已排除');
    expect(markdown).toContain('和主题色无关');
  });

  it('records report paths so planning can open the evidence', () => {
    expect(markdown).toContain('research/reports/ref-1.md');
    expect(markdown).toContain('参考：1 个（已收口 1 个）');
  });

  it('drops sections that would be empty instead of printing bare headings', () => {
    const minimal = buildHandoffMarkdown({
      workspace: '/tmp/demo',
      title: '空项目',
      at: '2026-11-02T00:00:00Z',
      refs: [ref({ status: 'completed', findings: [] })],
    });
    expect(minimal).not.toContain('## 一、已采纳');
    expect(minimal).not.toContain('## 四、已排除');
  });

  it('hands undecided findings to planning instead of dropping them', () => {
    const withUndecided = buildHandoffMarkdown({
      workspace: '/tmp/demo',
      at: '2026-11-02T00:00:00Z',
      refs: [ref({ status: 'completed', findings: [finding('f1', 'none', '没人表态的发现')] })],
    });
    expect(withUndecided).toContain('## 三、还没定（规划时先问我要不要）');
    expect(withUndecided).toContain('没人表态的发现');
    expect(withUndecided).toContain('还没定 1 条');
  });

  it('lists failed references separately and keeps their findings out of planning', () => {
    const withFailure = buildHandoffMarkdown({
      workspace: '/tmp/demo',
      at: '2026-11-02T00:00:00Z',
      refs: [
        ref({ status: 'completed', findings: [finding('f1', 'adopted', '能用的结论')] }),
        ref({
          id: 'ref-2',
          name: '打不开的站',
          status: 'failed',
          summary: '页面需要登录',
          findings: [finding('f2', 'adopted', '不该出现的结论')],
        }),
      ],
    });
    expect(withFailure).toContain('拆解失败 1 个');
    expect(withFailure).toContain('## 七、拆解失败（不作规划依据）');
    expect(withFailure).toContain('打不开的站');
    expect(withFailure).not.toContain('不该出现的结论');
  });
});
