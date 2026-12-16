/**
 * Entering from the assistant library replaces the four stage buttons with the
 * assistant that was picked. The point of the card is that the screen now says
 * which assistant, on which runtime, with which model — the three facts the old
 * home screen left out, which is why "did it even use my assistant?" had no
 * answer. These tests pin that content and the single way back.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import AssistantModeBar, {
  resolveBackendLabel,
  resolveModelLabel,
} from '@/renderer/pages/guid/ProductWorkbench/AssistantModeBar';
import type { Assistant } from '@/common/types/agent/assistantTypes';

const catalog = vi.hoisted(() => ({ agents: [] as Array<{ id: string; name: string }> }));

vi.mock('@/renderer/hooks/agent/useManagedAgents', () => ({
  useManagedAgentRuntimeCatalog: () => catalog.agents,
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => (key === 'guid.product.assistantMode.offline' ? '离线' : '返回产品流程'),
    i18n: { language: 'zh-CN' },
  }),
}));

vi.mock('@/renderer/components/agent/ThemedLogo', () => ({ default: () => null }));
vi.mock('@/renderer/utils/model/assistantAvatar', () => ({
  resolveAssistantAvatar: () => ({ kind: 'fallback' as const }),
}));

const makeAssistant = (overrides: Partial<Assistant> = {}): Assistant =>
  ({
    id: 'product-manager',
    source: 'builtin',
    name: 'AI Product Manager',
    name_i18n: { 'zh-CN': 'AI 产品经理' },
    description_i18n: {},
    enabled: true,
    sort_order: 1,
    agent_id: '484e4bf2',
    agent: { type: 'acp', source: 'builtin', acp_backend: 'pi' },
    agent_status: 'online',
    ...overrides,
  }) as Assistant;

describe('AssistantModeBar', () => {
  beforeEach(() => {
    catalog.agents = [];
  });

  it('names the assistant, its runtime and its model', () => {
    render(
      <AssistantModeBar
        assistant={makeAssistant()}
        modelId='aihubmix/deepseek-v4.1-flash'
        onBack={() => undefined}
      />
    );

    expect(screen.getByTestId('guid-assistant-mode-name')).toHaveTextContent('AI 产品经理');
    expect(screen.getByTestId('guid-assistant-mode-meta')).toHaveTextContent('Pi · deepseek-v4.1-flash');
  });

  it('names a custom harness through the runtime catalog', () => {
    // A custom agent has no backend slug; without the catalog row the card
    // would show a bare model with no runtime at all.
    catalog.agents = [{ id: '57d11855', name: 'DeepSeek Harness' }];
    render(
      <AssistantModeBar
        assistant={makeAssistant({
          id: 'product-developer',
          name_i18n: { 'zh-CN': '开发产品' },
          agent_id: '57d11855',
          agent: { type: 'acp', source: 'custom' },
        })}
        onBack={() => undefined}
      />
    );

    expect(screen.getByTestId('guid-assistant-mode-meta')).toHaveTextContent('DeepSeek Harness');
  });

  it('marks an offline assistant instead of pretending it is ready', () => {
    render(<AssistantModeBar assistant={makeAssistant({ agent_status: 'offline' })} onBack={() => undefined} />);

    expect(screen.getByTestId('guid-assistant-mode')).toHaveTextContent('离线');
  });

  it('exposes exactly one way back to the stage row', () => {
    const onBack = vi.fn();
    render(<AssistantModeBar assistant={makeAssistant()} onBack={onBack} />);

    fireEvent.click(screen.getByTestId('guid-assistant-mode-back'));

    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('keeps the name row even when the catalog has not arrived yet', () => {
    render(<AssistantModeBar onBack={() => undefined} />);

    expect(screen.getByTestId('guid-assistant-mode')).toBeTruthy();
    expect(screen.queryByTestId('guid-assistant-mode-meta')).toBeNull();
  });
});

describe('resolveBackendLabel', () => {
  it('maps runtime slugs to product names', () => {
    expect(resolveBackendLabel(makeAssistant({ agent: { type: 'acp', source: 'builtin', acp_backend: 'pi' } }))).toBe(
      'Pi'
    );
    expect(resolveBackendLabel(makeAssistant({ agent: { type: 'aionrs', source: 'internal' } }))).toBe('Workbench CLI');
  });

  it('capitalises an unknown slug rather than dropping it', () => {
    expect(resolveBackendLabel(makeAssistant({ agent: { type: 'acp', source: 'custom', acp_backend: 'zzz' } }))).toBe(
      'Zzz'
    );
    expect(resolveBackendLabel(undefined)).toBe('');
  });
});

describe('resolveModelLabel', () => {
  it('strips the provider prefix', () => {
    expect(resolveModelLabel('aihubmix/deepseek-v4.1-flash')).toBe('deepseek-v4.1-flash');
  });

  it('hides placeholders that name no real model', () => {
    expect(resolveModelLabel('default')).toBe('');
    expect(resolveModelLabel(undefined)).toBe('');
  });
});
