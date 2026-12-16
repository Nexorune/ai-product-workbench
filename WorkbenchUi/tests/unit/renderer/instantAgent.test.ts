/**
 * 「即时任务」 must never land on the built-in `aionrs` runtime.
 *
 * The bug this pins down: `aionrs` reports `online` even with zero providers.
 * The previous rule only checked `agent_status === 'online'`, so the first row
 * (Workbench CLI) won and the user landed on a "configure a model" banner — the
 * opposite of what an instant task promises.
 */
import { describe, expect, it } from 'vitest';
import type { Assistant } from '@/common/types/agent/assistantTypes';
import { isInstantReady, pickInstantAgent } from '@/renderer/pages/guid/ProductWorkbench/instantAgent';

function makeAssistant(overrides: Partial<Assistant> = {}): Assistant {
  return {
    id: 'agent',
    source: 'generated',
    name: 'Agent',
    name_i18n: {},
    description_i18n: {},
    enabled: true,
    sort_order: 0,
    agent_id: 'agent-metadata',
    enabled_skills: [],
    custom_skill_names: [],
    disabled_builtin_skills: [],
    context_i18n: {},
    prompts: [],
    prompts_i18n: {},
    models: [],
    agent_status: 'online',
    team_selectable: false,
    deletable: false,
    ...overrides,
  };
}

const acpAgent = (backend: string) =>
  makeAssistant({
    id: `bare:${backend}`,
    name: backend,
    agent: { type: 'acp', source: 'builtin', acp_backend: backend },
  });

const builtinRuntime = (id = 'bare:aionrs') =>
  makeAssistant({
    id,
    name: 'Workbench CLI',
    agent: { type: 'aionrs', source: 'internal' },
  });

describe('isInstantReady', () => {
  it('rejects the built-in runtime even when it reports online', () => {
    expect(isInstantReady(builtinRuntime())).toBe(false);
  });

  it('accepts a connected external agent', () => {
    expect(isInstantReady(acpAgent('codex'))).toBe(true);
  });

  it('rejects an offline agent', () => {
    expect(isInstantReady(makeAssistant({ ...acpAgent('cursor'), agent_status: 'offline' }))).toBe(false);
  });

  it('rejects a disabled agent', () => {
    expect(isInstantReady(makeAssistant({ ...acpAgent('pi'), enabled: false }))).toBe(false);
  });

  it('accepts a custom acp agent that carries no backend slug', () => {
    // Script-based harnesses are identified by their launch command, so
    // `acp_backend` is absent even though they run fine.
    expect(isInstantReady(makeAssistant({ agent: { type: 'acp', source: 'custom' } }))).toBe(true);
  });

  it('rejects a row with no agent binding at all', () => {
    expect(isInstantReady(makeAssistant({ agent: undefined }))).toBe(false);
  });

  it('rejects the product stages', () => {
    expect(
      isInstantReady(
        makeAssistant({
          id: 'product-manager',
          agent: { type: 'aionrs', source: 'internal' },
        })
      )
    ).toBe(false);
  });
});

describe('pickInstantAgent', () => {
  it('skips the built-in runtime and returns the first connected agent', () => {
    const picked = pickInstantAgent([
      builtinRuntime(),
      acpAgent('pi'),
      acpAgent('codex'),
    ]);
    expect(picked?.id).toBe('bare:pi');
  });

  it('keeps a script-based harness in the running instead of skipping it', () => {
    const picked = pickInstantAgent([
      makeAssistant({ id: 'bare:harness', name: 'DeepSeek Harness', agent: { type: 'acp', source: 'custom' } }),
      acpAgent('cursor'),
    ]);
    expect(picked?.id).toBe('bare:harness');
  });

  it('returns undefined when nothing is connected', () => {
    expect(pickInstantAgent([builtinRuntime(), makeAssistant({ ...acpAgent('pi'), agent_status: 'offline' })])).toBe(
      undefined
    );
  });
});
