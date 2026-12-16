import { ipcBridge } from '@/common';
import type { ProductWorkflowStage } from '@/common/types/project';
import { Button, Input, Message, Modal, Popconfirm } from '@arco-design/web-react';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import useSWR from 'swr';
import { PreviewProvider } from '@/renderer/pages/conversation/Preview';
import { getChatSurfaceWidthClass } from '@/renderer/pages/conversation/utils/chatSurfaceWidth';
import ProductWorkflow from '@/renderer/pages/guid/ProductWorkbench/ProductWorkflow';
import { PRODUCT_RECORD_KEY } from '@/renderer/pages/guid/ProductWorkbench/useProductFlow';
import styles from '@/renderer/pages/guid/ProductWorkbench/ProductFlow.module.css';
import { canDecideStage } from './chatStageVerdict';

/**
 * The stage's acceptance decision, next to the work it is about.
 *
 * The gate itself belongs on the server: a product stage cannot move on until
 * the user accepts it. But the decision used to live only on the home page, so
 * a blocked turn in the conversation left the user with an English error and no
 * way forward on that screen. This bar appears only while this conversation's
 * own stage is waiting — otherwise the chat stays exactly as it was.
 */
const StageGateBar: React.FC<{
  workspace?: string;
  assistantId?: string;
  skills?: string[];
  enabled?: boolean;
}> = ({ workspace, assistantId, skills, enabled = true }) => {
  const { t } = useTranslation();
  const [materialsOpen, setMaterialsOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const { data: record, mutate } = useSWR(
    enabled && workspace ? [PRODUCT_RECORD_KEY, workspace] : null,
    () => ipcBridge.product.status.invoke({ workspace: workspace! }).catch((): undefined => undefined),
    { refreshInterval: 5000 }
  );

  const current = record?.workflow?.current_stage;
  const stage: ProductWorkflowStage | null =
    current && current !== 'completed' && record?.workflow?.stages?.[current]?.status === 'review' ? current : null;
  const mine = stage ? canDecideStage(assistantId, stage, { skills }) : false;

  if (!enabled || !workspace || !stage || !mine || !record) return null;

  const stageName = t(`guid.product.workflow.stages.${stage}`, { defaultValue: stage });

  const act = async (action: 'approve' | 'reject', text?: string) => {
    if (!record.version || busy) return;
    setBusy(true);
    try {
      await ipcBridge.product.workflow.invoke({
        workspace,
        version: record.version,
        revision: record.workflow?.revision,
        stage,
        action,
        ...(action === 'reject' ? { reason: (text ?? '').trim() } : {}),
      });
      await mutate();
      Message.success(
        action === 'approve'
          ? t('conversation.stageGate.approved', { stage: stageName })
          : t('conversation.stageGate.rejected', { stage: stageName })
      );
      setMaterialsOpen(false);
      setRejectOpen(false);
      setReason('');
    } catch {
      Message.error(t('conversation.stageGate.actionError'));
      await mutate();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {/* Same width class as the composer below, so the bar lines up with the
          input box instead of spanning the full chat column. */}
      <div className={getChatSurfaceWidthClass()}>
        <div className={styles.stageGate} data-testid='stage-gate-bar' role='status'>
          <span className={styles.stageGateDot} />
          <span className={styles.stageGateText}>{t('conversation.stageGate.title', { stage: stageName })}</span>
          <span className={styles.stageGateHint}>{t('conversation.stageGate.hint')}</span>
          <div className={styles.stageGateActions}>
            <Button size='mini' type='text' onClick={() => setMaterialsOpen(true)}>
              {t('conversation.stageGate.view')}
            </Button>
            <Popconfirm
              title={t('conversation.stageGate.approveConfirm', { stage: stageName })}
              onOk={() => void act('approve')}
            >
              <Button size='mini' type='primary' loading={busy}>
                {t('conversation.stageGate.approve')}
              </Button>
            </Popconfirm>
            <Button size='mini' type='text' status='danger' onClick={() => setRejectOpen(true)}>
              {t('conversation.stageGate.reject')}
            </Button>
          </div>
        </div>
      </div>

      <Modal
        visible={materialsOpen}
        title={t('conversation.stageGate.materialsTitle', { stage: stageName })}
        footer={null}
        // The documents are long. Centring a tall modal pushes its header — and
        // the close icon — above the window, into the titlebar's drag strip,
        // where clicks never reach the button. Anchor it below the titlebar and
        // let only the document area scroll.
        alignCenter={false}
        style={{ width: 880, maxWidth: '94vw', top: 64 }}
        onCancel={() => setMaterialsOpen(false)}
        unmountOnExit
      >
        <div className={styles.materialsBody} data-testid='stage-gate-materials'>
          <PreviewProvider>
            <ProductWorkflow
              key={`${workspace}:${record.version}`}
              workspace={workspace}
              record={record}
              compact
              onChange={(next) => void mutate(next, { revalidate: false })}
              onRefresh={async () => {
                await mutate();
              }}
            />
          </PreviewProvider>
        </div>
      </Modal>

      <Modal
        visible={rejectOpen}
        title={t('conversation.stageGate.rejectTitle', { stage: stageName })}
        okText={t('conversation.stageGate.rejectConfirm')}
        cancelText={t('conversation.stageGate.cancel')}
        confirmLoading={busy}
        okButtonProps={{ disabled: !reason.trim() }}
        onOk={() => void act('reject', reason)}
        onCancel={() => {
          setRejectOpen(false);
          setReason('');
        }}
        unmountOnExit
      >
        <Input.TextArea
          value={reason}
          onChange={setReason}
          placeholder={t('conversation.stageGate.rejectPlaceholder')}
          autoSize={{ minRows: 3, maxRows: 6 }}
        />
      </Modal>
    </>
  );
};

export default StageGateBar;
