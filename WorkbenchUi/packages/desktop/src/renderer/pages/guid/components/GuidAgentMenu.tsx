/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Assistant } from '@/common/types/agent/assistantTypes';
import { resolveLocaleKey } from '@/common/utils';
import AgentToolMenu, { buildAgentChoices, resolveSelectedAgentId } from '@/renderer/components/agent/AgentToolMenu';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

type GuidAgentMenuProps = {
  assistants: Assistant[];
  selectedAssistantId: string | null;
  /** Selects the assistant that runs on the chosen agent (`bare:<agentId>`). */
  onSelectAssistant: (assistantId: string) => void;
};

/**
 * Home-page "Agent" row of the model dropdown: the engine the next
 * conversation will run on.
 *
 * Picking an entry selects that agent's own assistant, which is exactly what
 * the assistant catalog expresses — the runtime agent is decided by the
 * assistant at conversation creation, so this row and the assistant picker are
 * two views of the same choice.
 */
const GuidAgentMenu: React.FC<GuidAgentMenuProps> = ({ assistants, selectedAssistantId, onSelectAssistant }) => {
  const { t, i18n } = useTranslation();
  const localeKey = resolveLocaleKey(i18n.language || 'en-US');
  const choices = useMemo(() => buildAgentChoices(assistants, localeKey), [assistants, localeKey]);
  const currentAgentId = useMemo(
    () => resolveSelectedAgentId(assistants, selectedAssistantId),
    [assistants, selectedAssistantId]
  );

  if (choices.length < 2) return null;

  return (
    <AgentToolMenu
      label={t('agent.switcher.label')}
      choices={choices}
      currentAgentId={currentAgentId}
      fallbackLabel={t('agent.switcher.unknown')}
      onSelect={(choice) => onSelectAssistant(choice.assistant.id)}
    />
  );
};

export default GuidAgentMenu;
