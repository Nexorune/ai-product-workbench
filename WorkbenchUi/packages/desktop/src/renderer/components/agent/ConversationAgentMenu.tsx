/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ipcBridge } from '@/common';
import type { ISessionMcpServer, TChatConversation } from '@/common/config/storage';
import type { Assistant } from '@/common/types/agent/assistantTypes';
import { resolveLocaleKey } from '@/common/utils';
import { getConversationCreateErrorMessage } from '@/renderer/pages/conversation/utils/conversationCreateError';
import { emitter } from '@/renderer/utils/emitter';
import { Message, Modal } from '@arco-design/web-react';
import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import useSWR from 'swr';
import AgentToolMenu, {
  type AgentChoice,
  buildAgentChoices,
  resolveCurrentAgentId,
} from './AgentToolMenu';

type ConversationAgentMenuProps = {
  conversation: TChatConversation;
};

/**
 * "Agent" row of the conversation's model dropdown.
 *
 * A conversation's runtime agent is fixed at creation (the ACP session belongs
 * to that agent process), so switching opens a NEW conversation on the chosen
 * agent and carries the workspace/MCP context over. History stays in the
 * original conversation; the menu says so under the list.
 */
const ConversationAgentMenu: React.FC<ConversationAgentMenuProps> = ({ conversation }) => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [switching, setSwitching] = useState(false);

  const { data: assistants } = useSWR('assistants.list', () =>
    ipcBridge.assistants.list.invoke().catch(() => [] as Assistant[])
  );

  const localeKey = resolveLocaleKey(i18n.language || 'en-US');
  const catalog = assistants ?? [];
  const choices = useMemo(() => buildAgentChoices(catalog, localeKey), [catalog, localeKey]);
  const currentAgentId = useMemo(() => resolveCurrentAgentId(conversation, catalog), [conversation, catalog]);

  const handleSwitch = useCallback(
    async (choice: AgentChoice) => {
      if (switching || choice.agentId === currentAgentId) return;
      setSwitching(true);
      try {
        const extra = (conversation.extra ?? {}) as Record<string, unknown>;
        const workspace = typeof extra.workspace === 'string' ? extra.workspace : '';
        const mcpServerIds = Array.isArray(extra.mcp_server_ids) ? (extra.mcp_server_ids as string[]) : [];
        const sessionMcpServers = Array.isArray(extra.session_mcp_servers)
          ? (extra.session_mcp_servers as ISessionMcpServer[])
          : [];

        const created = await ipcBridge.conversation.create.invoke({
          name: conversation.name || undefined,
          assistant: { id: choice.assistant.id, locale: localeKey },
          extra: {
            workspace,
            custom_workspace: extra.custom_workspace === true,
            selected_mcp_server_ids: mcpServerIds,
            selected_session_mcp_servers: sessionMcpServers,
          },
        });

        if (!created?.id) {
          Message.error(t('agent.switcher.switchFailed'));
          return;
        }

        emitter.emit('chat.history.refresh');
        Message.success(t('agent.switcher.switchSuccess', { name: choice.label }));
        await navigate(`/conversation/${created.id}`);
      } catch (error) {
        console.error('[AgentSwitcher] Failed to switch agent:', error);
        Message.error(getConversationCreateErrorMessage(error, t));
      } finally {
        setSwitching(false);
      }
    },
    [conversation, currentAgentId, localeKey, navigate, switching, t]
  );

  /**
   * Picking an agent here cannot take effect in place, so the click is only a
   * request: the confirm dialog states what will actually happen (a new
   * conversation, history left behind) before anything is created.
   */
  const requestSwitch = useCallback(
    (choice: AgentChoice) => {
      if (switching || choice.agentId === currentAgentId) return;
      Modal.confirm({
        title: t('agent.switcher.confirmTitle'),
        content: t('agent.switcher.confirmContent', { name: choice.label }),
        okText: t('agent.switcher.confirmOk'),
        cancelText: t('common.cancel'),
        alignCenter: true,
        style: { borderRadius: '12px' },
        onOk: () => handleSwitch(choice),
      });
    },
    [currentAgentId, handleSwitch, switching, t]
  );

  if (choices.length < 2) return null;

  return (
    <AgentToolMenu
      label={t('agent.switcher.label')}
      choices={choices}
      currentAgentId={currentAgentId}
      fallbackLabel={t('agent.switcher.unknown')}
      loading={switching}
      notice={t('agent.switcher.newConversationHint')}
      onSelect={requestSwitch}
    />
  );
};

export default ConversationAgentMenu;
