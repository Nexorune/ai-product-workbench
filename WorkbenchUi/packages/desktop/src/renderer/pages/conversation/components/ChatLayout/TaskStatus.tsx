import React, { useCallback, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getConversationRuntimeViewSnapshot,
  subscribeConversationRuntimeView,
} from '../../runtime/conversationRuntimeViewStore';
import styles from './TaskStatus.module.css';

/** Read the shared runtime snapshot without starting another hydration request. */
const TaskStatus: React.FC<{ conversationId: string }> = ({ conversationId }) => {
  const { t } = useTranslation();
  const getSnapshot = useCallback(() => getConversationRuntimeViewSnapshot(conversationId), [conversationId]);
  const view = useSyncExternalStore(subscribeConversationRuntimeView, getSnapshot, getSnapshot);
  const stopping = view.localStopping || view.state === 'cancelling';
  const waiting = !stopping && (view.pendingConfirmations > 0 || view.state === 'waiting_confirmation');
  const key = stopping
    ? 'cancelling'
    : waiting
      ? 'waiting'
      : view.localSubmitting
        ? 'starting'
        : !view.hydrated
          ? 'syncing'
          : view.state === 'restarting'
            ? 'restarting'
            : view.state === 'starting'
              ? 'starting'
              : view.isProcessing
                ? 'running'
                : 'idle';
  const active = ['running', 'starting', 'restarting', 'cancelling', 'syncing'].includes(key);
  return (
    <div className={styles.status} role='status' aria-live='polite' data-state={key}>
      <span className={`${styles.dot} ${waiting ? styles.waiting : active ? styles.active : ''}`} aria-hidden='true' />
      <span>{t(`conversation.taskStatus.${key}`)}</span>
      {waiting && view.pendingConfirmations > 0 && (
        <span className={styles.detail}>
          {t('conversation.taskStatus.confirmations', { count: view.pendingConfirmations })}
        </span>
      )}
    </div>
  );
};
export default TaskStatus;
