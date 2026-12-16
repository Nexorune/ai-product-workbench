/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Assistant } from '@/common/types/agent/assistantTypes';
import type { TChatConversation } from '@/common/config/storage';
import WorkbenchInlineSearchInput from '@/renderer/components/base/WorkbenchInlineSearchInput';
import { resolveAssistantConfigId } from '@/renderer/hooks/agent/usePresetAssistantInfo';
import { resolveAssistantAvatar } from '@/renderer/utils/model/assistantAvatar';
import { selectableAssistants } from '@/renderer/utils/model/assistantSelection';
import { Menu } from '@arco-design/web-react';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ThemedLogo from './ThemedLogo';
import {
  RUNTIME_SUBMENU_TRIGGER_PROPS,
  RuntimeSelectorCheckedItem,
  RuntimeSelectorSubMenuTitle,
} from './runtimeSelectorOptions';

/**
 * Agent backends the agent switcher can hand work to.
 *
 * `aionrs` (the built-in CLI) is deliberately absent: it needs a configured
 * provider/model before a conversation can start, so offering it next to the
 * CLI agents would turn a one-click switch into a dead end.
 */
const SWITCHABLE_AGENT_TYPES = new Set(['acp', 'antigravity']);

export type AgentChoice = {
  /** Runtime row id (`agent_metadata.id`), shared by every assistant bound to it. */
  agentId: string;
  /** Assistant used when starting work on this agent. */
  assistant: Assistant;
  label: string;
  description?: string;
  avatar?: string;
  /** Last known connectivity; `online` entries lead the list. */
  status: 'online' | 'offline' | 'unchecked';
};

const resolveStatus = (assistant: Assistant): AgentChoice['status'] => {
  const status = assistant.agent_status;
  if (status === 'online' || status === 'offline') return status;
  return 'unchecked';
};

export function isSwitchableAgent(assistant: Assistant): boolean {
  if (!assistant?.enabled) return false;
  return SWITCHABLE_AGENT_TYPES.has(assistant.agent?.type ?? '');
}

function isGenerated(assistant: Assistant): boolean {
  return assistant.source === 'generated' || assistant.id.startsWith('bare:');
}

/**
 * One entry per runtime agent, not per assistant: several assistants can share
 * an agent (the product presets override `agent_id`), and the user is choosing
 * an engine, not a persona. A generated (`bare:<agentId>`) assistant wins when
 * present — it carries no preset rules, so picking it means "just use this
 * tool", which is what this entry promises.
 */
export function buildAgentChoices(assistants: Assistant[], localeKey: string): AgentChoice[] {
  const byAgent = new Map<string, Assistant>();

  for (const assistant of selectableAssistants(assistants)) {
    if (!isSwitchableAgent(assistant)) continue;
    const agentId = assistant.agent_id || assistant.id;
    const existing = byAgent.get(agentId);
    if (!existing || (!isGenerated(existing) && isGenerated(assistant))) {
      byAgent.set(agentId, assistant);
    }
  }

  return Array.from(byAgent, ([agentId, assistant]) => ({
    agentId,
    assistant,
    label: assistant.name_i18n?.[localeKey] || assistant.name || agentId,
    description: assistant.description_i18n?.[localeKey] || assistant.description || undefined,
    avatar: typeof assistant.avatar === 'string' ? assistant.avatar : undefined,
    status: resolveStatus(assistant),
  }));
}

/**
 * Which agent is currently answering / selected.
 *
 * The explicit assistant id is authoritative when it resolves against the FULL
 * assistant list — the choice list is deduped per agent, so a preset assistant
 * that overrides `agent_id` (product-manager → pi) is not itself an entry, yet
 * it still names the engine in use. Falls back to the runtime row id snapshotted
 * in `extra` (`custom_agent_id`, with `agent_id` as the older spelling).
 */
export function resolveCurrentAgentId(
  conversation: TChatConversation | undefined,
  assistants: Assistant[]
): string | null {
  if (!conversation) return null;
  const extra = (conversation.extra ?? {}) as Record<string, unknown>;

  const assistantId = resolveAssistantConfigId(conversation);
  if (assistantId) {
    const match = assistants.find(
      (assistant) =>
        assistant.id === assistantId ||
        `builtin-${assistant.id}` === assistantId ||
        `ext-${assistant.id}` === assistantId
    );
    if (match) return match.agent_id || match.id;
    if (assistantId.startsWith('bare:')) return assistantId.slice(5);
  }

  for (const key of ['custom_agent_id', 'agent_id'] as const) {
    const value = extra[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }

  return null;
}

/** Resolve the agent behind an assistant selected in an assistant-driven surface (home page). */
export function resolveSelectedAgentId(
  assistants: Assistant[],
  selectedAssistantId: string | null | undefined
): string | null {
  if (!selectedAssistantId) return null;
  const match = assistants.find(
    (assistant) =>
      assistant.id === selectedAssistantId ||
      `builtin-${assistant.id}` === selectedAssistantId ||
      `ext-${assistant.id}` === selectedAssistantId
  );
  if (match) return match.agent_id || match.id;
  return selectedAssistantId.startsWith('bare:') ? selectedAssistantId.slice(5) : null;
}

/** Small leading mark for one agent row (logo / emoji / generic robot). */
export const AgentChoiceLeading: React.FC<{ choice?: AgentChoice; className?: string }> = ({
  choice,
  className = 'h-14px w-14px shrink-0',
}) => {
  const resolved = resolveAssistantAvatar(choice?.avatar);
  if (resolved.kind === 'image') return <ThemedLogo src={resolved.value} alt='' className={className} />;
  if (resolved.kind === 'emoji') {
    return (
      <span aria-hidden='true' className='shrink-0 text-12px leading-none'>
        {resolved.value}
      </span>
    );
  }
  return null;
};

type AgentChoiceSubMenuProps = {
  /** First-level row label, e.g. Agent. */
  label: string;
  choices: AgentChoice[];
  currentAgentId: string | null;
  /** Label shown as the row's current value when the agent cannot be named. */
  fallbackLabel: string;
  loading?: boolean;
  /**
   * Footnote under the list. Surfaces call it when picking an agent does more
   * than swap a value here — in a running conversation it starts a new one, and
   * that has to be visible *before* the click, not only in a toast after it.
   */
  notice?: string;
  onSelect: (choice: AgentChoice) => void;
};

/**
 * "Agent" row inside the model dropdown.
 *
 * Lives in the same menu as 模型 / 思考强度 because that is where the runtime is
 * configured; a separate header pill duplicated the concept and crowded the
 * titlebar. The catalog carries every CLI agent the app knows how to drive
 * (40+), so the list has a search box, leads with online entries, and greys out
 * agents last seen offline instead of letting a click fail later.
 */
const AgentChoiceSubMenu: React.FC<AgentChoiceSubMenuProps> = ({
  label,
  choices,
  currentAgentId,
  fallbackLabel,
  loading = false,
  notice,
  onSelect,
}) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const currentChoice = choices.find((choice) => choice.agentId === currentAgentId);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return choices;
    return choices.filter((choice) =>
      `${choice.label} ${choice.description ?? ''}`.toLowerCase().includes(keyword)
    );
  }, [choices, query]);

  const availableChoices = filtered.filter((choice) => choice.status !== 'offline');
  const offlineChoices = filtered.filter((choice) => choice.status === 'offline');

  const renderChoice = (choice: AgentChoice) => (
    <Menu.Item
      key={`agent:${choice.agentId}`}
      data-agent-id={choice.agentId}
      disabled={choice.status === 'offline' || loading}
      className={choice.agentId === currentAgentId ? 'bg-2!' : ''}
      onClick={() => {
        if (choice.status !== 'offline' && !loading) onSelect(choice);
      }}
    >
      <RuntimeSelectorCheckedItem selected={choice.agentId === currentAgentId} description={choice.description}>
        <span className='flex items-center gap-6px min-w-0'>
          <AgentChoiceLeading choice={choice} className='h-16px w-16px shrink-0' />
          <span className='min-w-0 truncate'>{choice.label}</span>
        </span>
      </RuntimeSelectorCheckedItem>
    </Menu.Item>
  );

  return (
    <Menu.SubMenu
      key='agent-tool'
      triggerProps={RUNTIME_SUBMENU_TRIGGER_PROPS}
      title={<RuntimeSelectorSubMenuTitle label={label} value={currentChoice?.label ?? fallbackLabel} />}
    >
      <div className='px-6px pt-4px pb-6px' style={{ background: 'var(--color-bg-popup)' }}>
        <WorkbenchInlineSearchInput
          value={query}
          onChange={setQuery}
          placeholder={t('agent.switcher.searchPlaceholder')}
          data-testid='agent-switcher-search'
        />
      </div>
      <div className='dropdown-search-scroll max-h-280px overflow-y-auto'>
        {filtered.length === 0 ? (
          <div className='px-12px py-10px text-12px text-t-tertiary text-center'>{t('agent.switcher.noResults')}</div>
        ) : null}
        {availableChoices.length > 0 ? <Menu.ItemGroup>{availableChoices.map(renderChoice)}</Menu.ItemGroup> : null}
        {offlineChoices.length > 0 ? (
          <Menu.ItemGroup title={t('agent.switcher.offlineGroup')}>{offlineChoices.map(renderChoice)}</Menu.ItemGroup>
        ) : null}
      </div>
      {notice ? (
        <div
          data-testid='agent-switcher-notice'
          className='px-12px py-8px text-11px leading-16px text-t-tertiary border-t border-[var(--color-border-2)]'
        >
          {notice}
        </div>
      ) : null}
    </Menu.SubMenu>
  );
};

export default AgentChoiceSubMenu;
