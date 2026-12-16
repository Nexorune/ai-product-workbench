/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import type { Assistant } from '@/common/types/agent/assistantTypes';
import type { TChatConversation } from '@/common/config/storage';
import ConversationAgentMenu from '@/renderer/components/agent/ConversationAgentMenu';
import {
  buildAgentChoices,
  resolveCurrentAgentId,
  resolveSelectedAgentId,
} from '@/renderer/components/agent/AgentToolMenu';
import GuidAgentMenu from '@/renderer/pages/guid/components/GuidAgentMenu';

const state = vi.hoisted(() => ({
  assistants: [] as Assistant[],
  navigate: vi.fn(),
  create: vi.fn(),
  emit: vi.fn(),
  messageSuccess: vi.fn(),
  messageError: vi.fn(),
  modalConfirm: vi.fn(),
}));

vi.mock('@/common', () => ({
  ipcBridge: {
    assistants: { list: { invoke: vi.fn() } },
    conversation: { create: { invoke: (...args: unknown[]) => state.create(...args) } },
  },
}));

vi.mock('swr', () => ({
  default: () => ({ data: state.assistants, isLoading: false }),
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => state.navigate,
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { name?: string }) => {
      const labels: Record<string, string> = {
        'agent.switcher.label': 'Agent',
        'agent.switcher.unknown': '未选择 Agent',
        'agent.switcher.searchPlaceholder': '搜索 Agent',
        'agent.switcher.noResults': '没有匹配的 Agent',
        'agent.switcher.offlineGroup': '离线',
        'agent.switcher.newConversationHint': '切换 AI 工具会开启一个新的会话',
        'agent.switcher.confirmTitle': '新建会话并切换 Agent？',
        'agent.switcher.confirmOk': '新建并切换',
        'common.cancel': '取消',
      };
      if (key === 'agent.switcher.switchSuccess') return `已切换到 ${options?.name}`;
      if (key === 'agent.switcher.confirmContent') return `将新建一条会话改用 ${options?.name}`;
      return labels[key] ?? key;
    },
    i18n: { language: 'zh-CN' },
  }),
}));

vi.mock('@/renderer/hooks/agent/usePresetAssistantInfo', () => ({
  resolveAssistantConfigId: (conversation: TChatConversation) => {
    const extra = (conversation?.extra ?? {}) as { assistant_id?: string; preset_assistant_id?: string };
    return extra.assistant_id || extra.preset_assistant_id || null;
  },
}));

vi.mock('@/renderer/utils/model/assistantAvatar', () => ({
  resolveAssistantAvatar: () => ({ kind: 'fallback' }),
}));

vi.mock('@/renderer/utils/emitter', () => ({
  emitter: { emit: (...args: unknown[]) => state.emit(...args) },
}));

vi.mock('@/renderer/pages/conversation/utils/conversationCreateError', () => ({
  getConversationCreateErrorMessage: () => 'create failed',
}));

vi.mock('@/renderer/components/base/WorkbenchInlineSearchInput', () => ({
  default: ({
    value,
    onChange,
    placeholder,
    ...props
  }: {
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    'data-testid'?: string;
  }) => (
    <input
      {...props}
      aria-label={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}));

vi.mock('@arco-design/web-react', () => {
  const Menu = Object.assign(
    ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    {
      SubMenu: ({ children, title }: { children?: React.ReactNode; title?: React.ReactNode }) => (
        <div>
          <div data-testid='agent-submenu-title'>{title}</div>
          {children}
        </div>
      ),
      ItemGroup: ({ children, title }: { children?: React.ReactNode; title?: React.ReactNode }) => (
        <div>
          {title ? <span data-testid='agent-group-title'>{title}</span> : null}
          {children}
        </div>
      ),
      Item: ({
        children,
        onClick,
        disabled,
        ...props
      }: {
        children?: React.ReactNode;
        onClick?: () => void;
        disabled?: boolean;
        'data-agent-id'?: string;
      }) => (
        <button
          type='button'
          disabled={disabled}
          data-testid={`agent-option-${props['data-agent-id'] ?? 'hint'}`}
          onClick={() => {
            if (!disabled) onClick?.();
          }}
        >
          {children}
        </button>
      ),
    }
  );

  return {
    Menu,
    Message: {
      success: (...args: unknown[]) => state.messageSuccess(...args),
      error: (...args: unknown[]) => state.messageError(...args),
      info: vi.fn(),
    },
    Modal: {
      confirm: (...args: unknown[]) => state.modalConfirm(...args),
    },
    Tooltip: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  };
});

vi.mock('@icon-park/react', () => ({
  Down: () => <span aria-hidden='true'>v</span>,
  Robot: () => null,
}));

const makeAssistant = (overrides: Partial<Assistant>): Assistant =>
  ({
    id: 'bare:a',
    source: 'generated',
    name: 'Agent',
    name_i18n: {},
    description_i18n: {},
    enabled: true,
    sort_order: 0,
    agent_id: 'a',
    agent: { type: 'acp', source: 'builtin' },
    enabled_skills: [],
    custom_skill_names: [],
    disabled_builtin_skills: [],
    context_i18n: {},
    prompts: [],
    prompts_i18n: {},
    models: [],
    agent_status: 'online',
    team_selectable: true,
    deletable: false,
    ...overrides,
  }) as Assistant;

const piAssistant = makeAssistant({
  id: 'bare:484e4bf2',
  name: 'Pi',
  agent_id: '484e4bf2',
  agent: { type: 'acp', source: 'builtin', acp_backend: 'pi' },
});

const dshAssistant = makeAssistant({
  id: 'bare:57d11855',
  name: 'DeepSeek Harness',
  agent_id: '57d11855',
  name_i18n: { 'zh-CN': 'DeepSeek Harness' },
});

const productManagerOnPi = makeAssistant({
  id: 'product-manager',
  source: 'builtin',
  name: 'AI Product Manager',
  agent_id: '484e4bf2',
  agent: { type: 'acp', source: 'builtin', acp_backend: 'pi' },
});

const aionrsAssistant = makeAssistant({
  id: 'bare:632f31d2',
  name: 'Workbench CLI',
  agent_id: '632f31d2',
  agent: { type: 'aionrs', source: 'internal' },
});

const disabledAssistant = makeAssistant({
  id: 'bare:disabled',
  name: 'Disabled',
  agent_id: 'disabled',
  enabled: false,
});

const offlineAssistant = makeAssistant({
  id: 'bare:offline',
  name: 'Offline Tool',
  agent_id: 'offline',
  agent_status: 'offline',
});

const conversationOnPi = {
  id: 'conv-1',
  name: '会话一',
  type: 'acp',
  extra: { workspace: '/tmp/work', assistant_id: 'bare:484e4bf2', mcp_server_ids: ['m1'] },
} as unknown as TChatConversation;

describe('ConversationAgentMenu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.assistants = [piAssistant, dshAssistant, productManagerOnPi, aionrsAssistant, disabledAssistant];
    state.create.mockResolvedValue({ id: 'conv-2' });
  });

  describe('buildAgentChoices', () => {
    it('lists one entry per runtime agent and skips aionrs/disabled ones', () => {
      const choices = buildAgentChoices(state.assistants, 'zh-CN');
      expect(choices.map((choice) => choice.agentId)).toEqual(['484e4bf2', '57d11855']);
    });

    it('prefers the generated (bare) assistant when several share an agent', () => {
      const choices = buildAgentChoices(state.assistants, 'zh-CN');
      expect(choices.find((choice) => choice.agentId === '484e4bf2')?.assistant.id).toBe('bare:484e4bf2');
      expect(choices.find((choice) => choice.agentId === '484e4bf2')?.label).toBe('Pi');
    });

    it('carries the connectivity status so offline agents can be greyed out', () => {
      const choices = buildAgentChoices([...state.assistants, offlineAssistant], 'zh-CN');
      expect(choices.find((choice) => choice.agentId === 'offline')?.status).toBe('offline');
      expect(choices.find((choice) => choice.agentId === '57d11855')?.status).toBe('online');
    });
  });

  describe('resolveCurrentAgentId', () => {
    it('maps an explicit assistant id to its runtime agent', () => {
      expect(
        resolveCurrentAgentId(
          { extra: { assistant_id: 'product-manager' } } as unknown as TChatConversation,
          state.assistants
        )
      ).toBe('484e4bf2');
    });

    it('strips the bare: prefix when the assistant is not in the list', () => {
      expect(
        resolveCurrentAgentId(
          { extra: { preset_assistant_id: 'bare:57d11855' } } as unknown as TChatConversation,
          state.assistants
        )
      ).toBe('57d11855');
    });

    it('falls back to the runtime row id snapshotted in extra', () => {
      expect(
        resolveCurrentAgentId(
          { extra: { custom_agent_id: '57d11855' } } as unknown as TChatConversation,
          state.assistants
        )
      ).toBe('57d11855');
    });
  });

  it('states the consequence inside the menu, before anything is clicked', () => {
    render(<ConversationAgentMenu conversation={conversationOnPi} />);
    expect(screen.getByTestId('agent-switcher-notice')).toHaveTextContent('切换 AI 工具会开启一个新的会话');
  });

  it('asks for confirmation, then switches by opening a new conversation', async () => {
    render(<ConversationAgentMenu conversation={conversationOnPi} />);

    expect(screen.getByTestId('agent-submenu-title')).toHaveTextContent('Agent');
    expect(screen.getByTestId('agent-submenu-title')).toHaveTextContent('Pi');
    expect(screen.getByTestId('agent-switcher-search')).toHaveAttribute('aria-label', '搜索 Agent');

    fireEvent.click(screen.getByTestId('agent-option-57d11855'));

    // The click alone must not create anything: it only opens the dialog.
    expect(state.create).not.toHaveBeenCalled();
    expect(state.modalConfirm).toHaveBeenCalledTimes(1);

    const config = state.modalConfirm.mock.calls[0][0] as {
      title: string;
      content: string;
      cancelText: string;
      onOk: () => Promise<void>;
    };
    expect(config.title).toBe('新建会话并切换 Agent？');
    expect(config.content).toBe('将新建一条会话改用 DeepSeek Harness');
    expect(config.cancelText).toBe('取消');

    await act(async () => {
      await config.onOk();
    });

    await waitFor(() => expect(state.create).toHaveBeenCalledTimes(1));
    expect(state.create).toHaveBeenCalledWith(
      expect.objectContaining({
        assistant: expect.objectContaining({ id: 'bare:57d11855' }),
        extra: expect.objectContaining({
          workspace: '/tmp/work',
          selected_mcp_server_ids: ['m1'],
        }),
      })
    );
    await waitFor(() => expect(state.navigate).toHaveBeenCalledWith('/conversation/conv-2'));
    expect(state.emit).toHaveBeenCalledWith('chat.history.refresh');
    expect(state.messageSuccess).toHaveBeenCalledWith('已切换到 DeepSeek Harness');
  });

  it('does nothing when the current agent is picked again', () => {
    render(<ConversationAgentMenu conversation={conversationOnPi} />);
    fireEvent.click(screen.getByTestId('agent-option-484e4bf2'));
    expect(state.modalConfirm).not.toHaveBeenCalled();
    expect(state.create).not.toHaveBeenCalled();
  });

  it('greys out agents last seen offline instead of letting the click fail', () => {
    state.assistants = [...state.assistants, offlineAssistant];
    render(<ConversationAgentMenu conversation={conversationOnPi} />);
    expect(screen.getByTestId('agent-option-offline')).toBeDisabled();
  });

  describe('GuidAgentMenu', () => {
    it('reports the selected agent from the assistant catalog', () => {
      expect(resolveSelectedAgentId(state.assistants, 'product-manager')).toBe('484e4bf2');
      expect(resolveSelectedAgentId(state.assistants, 'bare:57d11855')).toBe('57d11855');
      expect(resolveSelectedAgentId(state.assistants, null)).toBeNull();
    });

    it('selects the chosen agent’s own assistant on the home page', () => {
      const onSelectAssistant = vi.fn();
      render(
        <GuidAgentMenu
          assistants={state.assistants}
          selectedAssistantId='bare:484e4bf2'
          onSelectAssistant={onSelectAssistant}
        />
      );

      expect(screen.getByTestId('agent-submenu-title')).toHaveTextContent('Pi');
      fireEvent.click(screen.getByTestId('agent-option-57d11855'));
      expect(onSelectAssistant).toHaveBeenCalledWith('bare:57d11855');
    });
  });
});
