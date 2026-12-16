import { replaceUpstreamBrand } from '@/common/branding';
import type { Assistant } from '@/common/types/agent/assistantTypes';
import ThemedLogo from '@/renderer/components/agent/ThemedLogo';
import { useManagedAgentRuntimeCatalog } from '@/renderer/hooks/agent/useManagedAgents';
import { resolveAssistantAvatar } from '@/renderer/utils/model/assistantAvatar';
import { Button } from '@arco-design/web-react';
import { Robot } from '@icon-park/react';
import React from 'react';
import { useTranslation } from 'react-i18next';
import styles from './ProductFlow.module.css';

/**
 * Backend ids are internal slugs (`pi`, `cursor`). The card is the only place on
 * the home screen that names the runtime, so it has to read as a product name
 * rather than a config value; unknown ids fall back to the capitalised slug
 * instead of disappearing.
 */
const BACKEND_LABEL: Record<string, string> = {
  pi: 'Pi',
  cursor: 'Cursor',
  codex: 'Codex',
  claude: 'Claude Code',
  gemini: 'Gemini',
  aionrs: 'Workbench CLI',
  qwen: 'Qwen',
  iflow: 'iFlow',
  opencode: 'OpenCode',
};

export function resolveBackendLabel(assistant?: Assistant): string {
  if (!assistant?.agent) return '';
  const backend = assistant.agent.acp_backend || assistant.agent.type;
  if (!backend) return '';
  const known = BACKEND_LABEL[backend.toLowerCase()];
  if (known) return known;
  return backend.charAt(0).toUpperCase() + backend.slice(1);
}

/**
 * A model id such as `aihubmix/deepseek-v4.1-flash` carries a provider prefix
 * that means nothing on the home screen. `default` is the placeholder some
 * backends report before the handshake picks a real model — showing it would
 * suggest a choice that was never made.
 */
export function resolveModelLabel(modelId?: string): string {
  if (!modelId) return '';
  const tail = modelId.includes('/') ? (modelId.split('/').pop() ?? '') : modelId;
  if (!tail || tail === 'default' || tail === 'auto') return '';
  return tail;
}

/**
 * Replaces the four product entries when the user arrives from the assistant
 * library with one specific assistant in hand.
 *
 * Keeping the four stage buttons on screen next to an unrelated preset was the
 * confusing part: nothing said which assistant was active, and the bottom agent
 * menu only names the runtime (Pi), never the preset. This card states the three
 * things that actually matter — who, on what runtime, with which model — and
 * gives one way back to the stages.
 */
const AssistantModeBar: React.FC<{
  assistant?: Assistant;
  modelId?: string;
  onBack: () => void;
}> = ({ assistant, modelId, onBack }) => {
  const { t, i18n } = useTranslation();
  const localeKey = (i18n.language || 'zh-CN').replace('_', '-');
  const catalog = useManagedAgentRuntimeCatalog();
  const avatar = resolveAssistantAvatar(assistant?.avatar);
  const name = assistant ? replaceUpstreamBrand(assistant.name_i18n?.[localeKey] || assistant.name) : '';
  // A custom agent has no backend slug, so the catalog row is the only place
  // that knows it is called "DeepSeek Harness" rather than nothing at all.
  const agentName =
    (assistant ? catalog.find((item) => item.id === assistant.agent_id)?.name : '') || resolveBackendLabel(assistant);
  const model = resolveModelLabel(modelId);
  const offline = Boolean(assistant) && assistant?.agent_status === 'offline';

  return (
    <div className={styles.assistantMode} data-testid='guid-assistant-mode'>
      <div className={styles.assistantModeMain}>
        <span className={styles.assistantModeAvatar}>
          {avatar.kind === 'image' ? (
            <ThemedLogo src={avatar.value} alt='' className='object-contain' style={{ width: 22, height: 22 }} />
          ) : avatar.kind === 'emoji' ? (
            <span style={{ fontSize: 16 }}>{avatar.value}</span>
          ) : (
            <Robot theme='outline' size={16} />
          )}
        </span>
        <div className='min-w-0'>
          <div className={styles.assistantModeName} data-testid='guid-assistant-mode-name'>
            <span className='truncate'>{name}</span>
            <span
              aria-hidden='true'
              className={styles.assistantModeDot}
              style={{ background: offline ? 'var(--color-text-4)' : 'var(--color-success)' }}
            />
            {offline && (
              <span className='text-11px text-t-tertiary'>{t('guid.product.assistantMode.offline')}</span>
            )}
          </div>
          {(agentName || model) && (
            <div className={styles.assistantModeMeta} data-testid='guid-assistant-mode-meta'>
              {[agentName, model].filter(Boolean).join(' · ')}
            </div>
          )}
        </div>
      </div>
      <Button type='text' size='small' onClick={onBack} data-testid='guid-assistant-mode-back'>
        {t('guid.product.backToFlow')}
      </Button>
    </div>
  );
};

export default AssistantModeBar;
