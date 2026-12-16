import type { StageVerdictOutcome } from '@renderer/pages/conversation/ProductFlow/chatStageVerdict';
import { Message } from '@arco-design/web-react';
import type { TFunction } from 'i18next';

/**
 * Say what happened to a chat verdict, because nothing else in the chat does:
 * the workflow stages live on the project page, so an approval typed here
 * would otherwise be a silent write the user never sees confirmed.
 */
export function announceStageVerdict(outcome: StageVerdictOutcome | null, t: TFunction): void {
  if (!outcome) return;
  if (outcome.status === 'not-review') {
    Message.info(t('conversation.stageVerdict.notReview'));
    return;
  }
  const stage = t(`guid.product.workflow.stages.${outcome.stage}`, { defaultValue: outcome.stage });
  if (outcome.action === 'approve') {
    Message.success(t('conversation.stageVerdict.approved', { stage }));
    return;
  }
  Message.info(t('conversation.stageVerdict.rejected', { stage }));
}

export function announceStageVerdictFailure(t: TFunction): void {
  Message.warning(t('conversation.stageVerdict.failed'));
}
