/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { IMessageAcpPermission } from '@/common/chat/chatLib';
import { conversation } from '@/common/adapter/ipcBridge';
import {
  classifyAcpPermission,
  normalizePermissionOperationKind,
  PermissionRequestPanel,
  type PermissionIntent,
  type PermissionOperationKind,
} from '../components/MessagePermission';
import React, { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * ACP agents send their permission copy in their own language (`Allow once`,
 * `Read file`), and the panel used to print it verbatim — so a Chinese UI still
 * showed English buttons. The option's semantic `kind` is part of the protocol,
 * so it can be localised reliably; the agent's own text is kept as the subtitle
 * instead of being replaced, since it often names the concrete file or command.
 */
const OPTION_LABEL_KEY: Record<PermissionIntent, string | null> = {
  'allow-once': 'messages.permissionOption.allowOnce',
  'allow-always': 'messages.permissionOption.allowAlways',
  'reject-once': 'messages.permissionOption.rejectOnce',
  'reject-always': 'messages.permissionOption.rejectAlways',
  neutral: null,
};

const KIND_TITLE_KEY: Record<PermissionOperationKind, string> = {
  execute: 'messages.permissionKind.execute',
  edit: 'messages.permissionKind.edit',
  read: 'messages.permissionKind.read',
  fetch: 'messages.permissionKind.fetch',
  tool: 'messages.permissionKind.tool',
};

type MessageAcpPermissionProps = {
  message: IMessageAcpPermission;
};

const MessageAcpPermission: React.FC<MessageAcpPermissionProps> = React.memo(({ message }) => {
  const content = message.content || ({} as IMessageAcpPermission['content']);
  const { tool_call } = content;
  const options = Array.isArray(content.options) ? content.options : [];
  const { t } = useTranslation();
  const toolCallId = tool_call?.tool_call_id;
  const operationKind = normalizePermissionOperationKind(tool_call?.kind);

  const panelOptions = useMemo(
    () =>
      options.map((option, index) => {
        const fallbackId = `option_${index}`;
        const value = option?.option_id || fallbackId;
        const intent = classifyAcpPermission(option?.kind || '');
        const labelKey = OPTION_LABEL_KEY[intent];
        return {
          id: `${value}:${index}`,
          value,
          label: labelKey
            ? t(labelKey)
            : option?.name
              ? t(option.name, { defaultValue: option.name })
              : `${t('messages.option')} ${index + 1}`,
          intent,
          testId: `message-acp-permission-option-${value}`,
        };
      }),
    [options, t]
  );

  const handleConfirm = useCallback(
    async (selectedValue: string) => {
      await conversation.confirmMessage.invoke({
        confirm_key: selectedValue,
        msg_id: message.id,
        conversation_id: message.conversation_id,
        call_id: toolCallId || message.id,
      });
    },
    [message.conversation_id, message.id, toolCallId]
  );

  if (!tool_call) {
    return null;
  }

  // Chinese title from the protocol-level operation kind; the agent's own
  // wording becomes the subtitle so the concrete target is not lost.
  const title = t(KIND_TITLE_KEY[operationKind]);
  const agentWording = (tool_call.title || tool_call.raw_input?.description || '').trim();
  const description = agentWording && agentWording !== title ? agentWording : undefined;
  // Fallback A (2026-08-04 spec): when raw_input carries no `command`, render the
  // raw_input itself as readable JSON instead of echoing the title (the old echo
  // produced cards like「命令: AskUserQuestion」with the actual question text —
  // the only user-readable content — silently dropped). No per-agent sniffing:
  // whatever the agent sent, the user can at least read it.
  const command =
    typeof tool_call.raw_input?.command === 'string' && tool_call.raw_input.command
      ? tool_call.raw_input.command
      : undefined;
  let rawDump: string | undefined;
  if (!command && tool_call.raw_input && typeof tool_call.raw_input === 'object') {
    const rest = Object.fromEntries(Object.entries(tool_call.raw_input).filter(([key]) => key !== 'description'));
    if (Object.keys(rest).length > 0) {
      try {
        rawDump = JSON.stringify(rest, null, 2);
      } catch {
        rawDump = undefined;
      }
    }
  }
  const detail = command ?? rawDump;

  return (
    <PermissionRequestPanel
      requestKey={`${message.id}:${tool_call.tool_call_id}`}
      testIdPrefix='message-acp-permission'
      title={title}
      description={description}
      operationKind={operationKind}
      showOperationBadge={false}
      detail={detail}
      detailLabelKey={command ? undefined : 'messages.requestDetails'}
      options={panelOptions}
      onConfirm={handleConfirm}
    />
  );
});

export default MessageAcpPermission;
