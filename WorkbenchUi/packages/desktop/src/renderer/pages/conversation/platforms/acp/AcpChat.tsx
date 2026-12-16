/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { IConversationMcpStatus } from '@/common/config/storage';
import type { ChatFileRef } from '@/common/types/chatFile';
import { ConversationProvider } from '@/renderer/hooks/context/ConversationContext';
import ConversationPlanBar from '@renderer/pages/conversation/PlanBar/ConversationPlanBar';
import HandoffPanel, { HandoffTrigger, useHandoff } from '@renderer/pages/conversation/ProductFlow/HandoffBar';
import { usePlanRecovery } from '@renderer/pages/conversation/PlanBar/usePlanRecovery';
import { CHAT_SURFACE_CONTAINER_CLASS } from '@/renderer/pages/conversation/utils/chatSurfaceWidth';
import { useTeamPermission } from '@/renderer/pages/team/hooks/TeamPermissionContext';
import type { TeamSendBoxRuntime } from '@/renderer/pages/team/components/teamSendRuntime';
import FlexFullContainer from '@renderer/components/layout/FlexFullContainer';
import MessageList from '@renderer/pages/conversation/Messages/MessageList';
import { ConversationArtifactProvider } from '@renderer/pages/conversation/Messages/artifacts';
import {
  MessageListLoadingProvider,
  MessageListProvider,
  MessagePaginationProvider,
  useMessageLstCache,
} from '@renderer/pages/conversation/Messages/hooks';
import { usePendingConfirmationsRecovery } from '@renderer/pages/conversation/Messages/usePendingConfirmationsRecovery';
import HOC from '@renderer/utils/ui/HOC';
import React from 'react';
import StageGateBar from '@renderer/pages/conversation/ProductFlow/StageGateBar';
import AcpE2EStreamInjector from './AcpE2EStreamInjector';
import AcpSendBox from './AcpSendBox';
import { useAcpMessage } from './useAcpMessage';

const AcpChat: React.FC<{
  conversation_id: string;
  workspace?: string;
  backend: string;
  session_mode?: string;
  agent_name?: string;
  cron_job_id?: string;
  hideSendBox?: boolean;
  emptySlot?: React.ReactNode;
  loadedSkills?: string[];
  loadedMcpServers?: string[];
  loadedMcpStatuses?: IConversationMcpStatus[];
  teamSendMessage?: (payload: { input: string; files: ChatFileRef[] }) => Promise<void>;
  teamRuntime?: TeamSendBoxRuntime;
  assistantId?: string;
  forkCapability?: { at_turn: boolean };
  promptCapability?: { image: boolean; audio: boolean };
  /** Team chats share a product workspace but must not show the product flow bar. */
  showProductFlow?: boolean;
}> = ({
  conversation_id,
  workspace,
  backend,
  session_mode,
  agent_name,
  cron_job_id,
  hideSendBox,
  emptySlot,
  loadedSkills,
  loadedMcpServers,
  loadedMcpStatuses,
  teamSendMessage,
  teamRuntime,
  assistantId,
  forkCapability,
  promptCapability,
  showProductFlow = true,
}) => {
  useMessageLstCache(conversation_id);
  usePendingConfirmationsRecovery(conversation_id);
  usePlanRecovery(conversation_id);
  const teamPermission = useTeamPermission();
  const messageState = useAcpMessage(conversation_id, {
    skipWarmup: Boolean(teamPermission),
    prepareRuntime: teamPermission?.warmupSession,
  });
  // The hand-off entry stays folded into the send box's tool cluster until the
  // user opens it: a permanent banner above the composer is visual noise in every
  // chat that happens to have an answer in it.
  const handoff = useHandoff(workspace, assistantId);
  const [handoffOpen, setHandoffOpen] = React.useState(false);
  // Switching conversations must not carry the open panel across: the panel's
  // content belongs to the conversation it was opened in.
  React.useEffect(() => setHandoffOpen(false), [conversation_id]);

  return (
    <ConversationProvider
      value={{
        conversation_id: conversation_id,
        workspace,
        type: 'acp',
        cron_job_id,
        hideSendBox,
        loadedSkills,
        loadedMcpServers,
        loadedMcpStatuses,
        assistantId,
        forkCapability,
        promptCapability,
      }}
    >
      <ConversationArtifactProvider conversation_id={conversation_id}>
        <div className={`${CHAT_SURFACE_CONTAINER_CLASS} flex-1 flex flex-col px-20px min-h-0`}>
          <FlexFullContainer>
            <MessageList className='flex-1' emptySlot={emptySlot} />
          </FlexFullContainer>
          <AcpE2EStreamInjector conversationId={conversation_id} />
          {showProductFlow && handoff && (
            <HandoffPanel
              open={handoffOpen}
              onClose={() => setHandoffOpen(false)}
              workspace={workspace ?? ''}
              content={handoff}
            />
          )}
          <ConversationPlanBar conversation_id={conversation_id} />
          <StageGateBar
            workspace={workspace}
            assistantId={assistantId}
            skills={loadedSkills}
            enabled={showProductFlow && !teamSendMessage}
          />
          {!hideSendBox && (
            <AcpSendBox
              conversation_id={conversation_id}
              backend={backend}
              session_mode={session_mode}
              agent_name={agent_name}
              messageState={messageState}
              teamSendMessage={teamSendMessage}
              teamRuntime={teamRuntime}
              handoffSlot={
                showProductFlow && handoff ? (
                  <HandoffTrigger open={handoffOpen} onToggle={() => setHandoffOpen((prev) => !prev)} />
                ) : null
              }
            ></AcpSendBox>
          )}
        </div>
      </ConversationArtifactProvider>
    </ConversationProvider>
  );
};

export default HOC.Wrapper(MessageListProvider, MessageListLoadingProvider, MessagePaginationProvider)(AcpChat);
