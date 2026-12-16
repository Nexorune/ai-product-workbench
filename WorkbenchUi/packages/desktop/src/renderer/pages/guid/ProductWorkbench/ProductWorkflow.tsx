import { Button, Checkbox, Image, Input, Message } from '@arco-design/web-react';
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ipcBridge } from '@/common';
import { localFileRef } from '@/common/types/chatFile';
import {
  PRODUCT_WORKFLOW_CHECKS,
  PRODUCT_WORKFLOW_STAGES,
  type ProductRecord,
  type ProductWorkflowRequest,
  type ProductWorkflowStage,
} from '@/common/types/project';
import { resolvePreviewPayload } from '@/renderer/utils/file/previewPayload';
import DocumentCard from './DocumentCard';
import styles from './ProductFlow.module.css';

const REQUIRED_DOCUMENTS: Record<ProductWorkflowStage, string[]> = {
  requirements: ['prd', 'prd_checklist'],
  technical: ['prd', 'technical', 'acceptance', 'plan'],
  backend: ['backend_plan', 'interfaces'],
  frontend: ['frontend_adaptation', 'frontend_plan'],
  deployment: ['deployment_plan'],
  closeout: ['readme', 'closeout'],
};
const DOCUMENT_LABELS = {
  prd: 'guid.product.workflow.documents.prd',
  prd_checklist: 'guid.product.workflow.documents.prdChecklist',
  technical: 'guid.product.workflow.documents.technical',
  acceptance: 'guid.product.workflow.documents.acceptance',
  plan: 'guid.product.workflow.documents.plan',
  backend_plan: 'guid.product.workflow.documents.backendPlan',
  interfaces: 'guid.product.workflow.documents.interfaces',
  frontend_adaptation: 'guid.product.workflow.documents.frontendAdaptation',
  frontend_plan: 'guid.product.workflow.documents.frontendPlan',
  deployment_plan: 'guid.product.workflow.documents.deploymentPlan',
  readme: 'guid.product.workflow.documents.readme',
  closeout: 'guid.product.workflow.documents.closeout',
} as const;

function hasWorkflowShape(record: ProductRecord): boolean {
  const workflow = record.workflow;
  return (
    !!workflow &&
    !!workflow.stages &&
    (workflow.current_stage === 'completed' || PRODUCT_WORKFLOW_STAGES.includes(workflow.current_stage)) &&
    PRODUCT_WORKFLOW_STAGES.every((id) => {
      const stage = workflow.stages[id];
      return (
        !!stage &&
        ['pending', 'working', 'review', 'approved'].includes(stage.status) &&
        !!stage.documents &&
        typeof stage.documents === 'object' &&
        Object.values(stage.documents).every(
          (doc) => !!doc && typeof doc.path === 'string' && typeof doc.content === 'string'
        ) &&
        (!stage.bundle ||
          (Array.isArray(stage.bundle.checklist) &&
            stage.bundle.checklist.every(
              (check) =>
                !!check && PRODUCT_WORKFLOW_CHECKS.includes(check.id) && ['yes', 'no', 'na'].includes(check.result)
            )))
      );
    })
  );
}

/** Client-side affordance only; the server rechecks the current artifacts at approval. */
export function workflowCanApprove(record: ProductRecord, stage: ProductWorkflowStage): boolean {
  const workflow = record.workflow;
  const current = workflow?.stages?.[stage];
  if (
    !workflow ||
    !hasWorkflowShape(record) ||
    record.workflow_current !== true ||
    workflow.version !== record.version ||
    workflow.current_stage !== stage ||
    current?.status !== 'review'
  )
    return false;
  if (
    PRODUCT_WORKFLOW_STAGES.slice(0, PRODUCT_WORKFLOW_STAGES.indexOf(stage)).some(
      (id) => workflow.stages[id].status !== 'approved'
    )
  )
    return false;
  if (
    REQUIRED_DOCUMENTS[stage].some(
      (key) =>
        !current.documents[key]?.content?.trim() || !current.documents[key]?.path || !current.documents[key]?.sha256
    )
  )
    return false;
  const checklist = current.bundle?.checklist ?? [];
  if (
    checklist.length !== PRODUCT_WORKFLOW_CHECKS.length ||
    PRODUCT_WORKFLOW_CHECKS.some((id) => checklist.filter((item) => item.id === id).length !== 1) ||
    checklist.some((item) => !['yes', 'na'].includes(item.result) || (item.result === 'na' && !item.reason?.trim()))
  )
    return false;
  const naAllowed = (id: string) => {
    if (stage === 'requirements' || stage === 'technical') return !['scope', 'state'].includes(id);
    if (stage === 'closeout') return !['scope', 'secrets', 'state'].includes(id);
    return stage === 'backend' && ['quality', 'responsive'].includes(id);
  };
  if (checklist.some((item) => item.result === 'na' && !naAllowed(item.id))) return false;
  if (stage === 'technical') {
    if (record.spec_current !== true) return false;
    const spec = record.spec;
    if (!spec) return false;
    if (
      (['prd', 'technical', 'acceptance', 'plan'] as const).some(
        (key) =>
          !spec[key] ||
          spec[key]?.sha256 !== current.documents[key]?.sha256 ||
          spec[key]?.path !== current.documents[key]?.path
      )
    )
      return false;
  }
  if (['backend', 'frontend', 'deployment'].includes(stage)) {
    if (
      !current.bundle?.screenshot?.path ||
      !current.bundle.screenshot.sha256 ||
      !current.bundle.instructions?.content?.trim()
    )
      return false;
    const latest = new Map(
      (record.evidence ?? [])
        .filter((item) => item.version === record.version && item.stage === stage && item.attempt === current.attempt)
        .map((item) => [item.kind, item])
    );
    if (
      !(['test', 'preview', 'model'] as const).every((kind) => {
        const evidence = latest.get(kind);
        return evidence?.status === 'passed' && evidence.detail?.trim() && evidence.at?.trim();
      })
    )
      return false;
  }
  return true;
}

type Props = {
  workspace: string;
  record: ProductRecord;
  onChange: (record: ProductRecord) => void;
  onRefresh: () => Promise<void>;
  /** Chat: only the stage waiting for the user, no six-step map. */
  compact?: boolean;
};

const ProductWorkflow: React.FC<Props> = ({ workspace, record, onChange, onRefresh, compact = false }) => {
  const { t } = useTranslation();
  const workflow = record.workflow;
  const [selected, setSelected] = useState<ProductWorkflowStage | null>(null);
  const currentStage = workflow?.current_stage === 'completed' ? 'closeout' : workflow?.current_stage;
  const active = compact ? currentStage : (selected ?? currentStage);
  const stage = active ? workflow?.stages?.[active] : undefined;
  const key = `${workspace}:${record.version}:${workflow?.revision}:${active}`;
  const [reviewed, setReviewed] = useState<string | null>(null);
  const [deployment, setDeployment] = useState<string | null>(null);
  const [reason, setReason] = useState({ key: '', text: '' });
  const [screenshot, setScreenshot] = useState({ key: '', content: '' });
  const [busy, setBusy] = useState(false);
  const currentKey = useRef(key);
  currentKey.current = key;
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const explanation = reason.key === key ? reason.text : '';
  const canApprove = !!active && workflowCanApprove(record, active);
  const isCurrent = workflow?.current_stage === active;
  const priorApproved =
    !!workflow &&
    !!active &&
    PRODUCT_WORKFLOW_STAGES.slice(0, PRODUCT_WORKFLOW_STAGES.indexOf(active)).every(
      (id) => workflow.stages?.[id]?.status === 'approved'
    );
  const canStart =
    isCurrent &&
    stage?.status === 'pending' &&
    workflow?.version === record.version &&
    record.workflow_current === true &&
    priorApproved;
  const canReopen =
    !!workflow &&
    !!active &&
    (workflow.current_stage === 'completed' ||
      PRODUCT_WORKFLOW_STAGES.indexOf(active) <= PRODUCT_WORKFLOW_STAGES.indexOf(workflow.current_stage)) &&
    (stage?.status === 'approved' || record.workflow_current === false);

  const act = async (action: ProductWorkflowRequest['action']) => {
    if (!record.version || busy) return;
    if (action === 'approve' && (!canApprove || reviewed !== key)) return;
    if (action === 'start' && (!canStart || (active === 'deployment' && deployment !== key))) return;
    if (['reject', 'reopen'].includes(action) && !explanation.trim()) return;
    const requestKey = key;
    setBusy(true);
    try {
      const result = await ipcBridge.product.workflow.invoke({
        workspace,
        version: record.version,
        ...(workflow ? { revision: workflow.revision, stage: active } : {}),
        action,
        ...(['reject', 'reopen'].includes(action) ? { reason: explanation.trim() } : {}),
      });
      if (!alive.current) return;
      if (currentKey.current !== requestKey) {
        await onRefresh();
        return;
      }
      setReviewed(null);
      setDeployment(null);
      setReason({ key: '', text: '' });
      setSelected(null);
      onChange(result);
      Message.success(t('guid.product.workflow.saved'));
    } catch (error) {
      if (!alive.current || currentKey.current !== requestKey) return;
      setReviewed(null);
      const conflict = error !== null && typeof error === 'object' && 'status' in error && error.status === 409;
      Message.error(t(conflict ? 'guid.product.workflow.conflict' : 'guid.product.workflow.actionError'));
      try {
        await onRefresh();
      } catch {
        if (alive.current && currentKey.current === requestKey) Message.error(t('guid.product.loadError'));
      }
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const viewScreenshot = async () => {
    const relative = stage?.bundle?.screenshot?.path;
    if (!relative || /^(?:[\\/]|[a-zA-Z]:)/.test(relative) || relative.split(/[\\/]/).includes('..')) return;
    const requestKey = key;
    setBusy(true);
    try {
      const result = await resolvePreviewPayload(
        localFileRef(`${workspace.replace(/[\\/]+$/, '')}/${relative}`),
        'image'
      );
      if (result.oversized || !/^data:image\/(?:png|jpeg|webp);base64,/i.test(result.content))
        throw new Error('Invalid image');
      if (alive.current && currentKey.current === requestKey) setScreenshot({ key, content: result.content });
    } catch {
      if (alive.current && currentKey.current === requestKey) Message.error(t('guid.workbench.previewError'));
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  if (!workflow)
    return (
      <section className={styles.notice} aria-label={t('guid.product.workflow.title')}>
        <p>{t('guid.product.workflow.enableHint')}</p>
        <Button loading={busy} disabled={!record.version} onClick={() => void act('enable')}>
          {t('guid.product.workflow.enable')}
        </Button>
      </section>
    );

  if (!hasWorkflowShape(record))
    return (
      <section aria-label={t('guid.product.workflow.title')} role='alert' className={styles.notice}>
        <p>{t('guid.product.workflow.changed')}</p>
        {(record.workflow_issues ?? []).map((issue, index) => (
          <p key={index}>{issue}</p>
        ))}
      </section>
    );

  return (
    <section aria-label={t('guid.product.workflow.title')}>
      {!compact && (
        <>
          <h3>{t('guid.product.workflow.title')}</h3>
          <p className={styles.muted}>{t('guid.product.version', { version: record.version })}</p>
          <p>{t('guid.product.workflow.hint')}</p>
          <div className={styles.workflowSteps}>
            {PRODUCT_WORKFLOW_STAGES.map((id, index) => (
              <Button
                key={id}
                type={active === id ? 'primary' : 'secondary'}
                aria-pressed={active === id}
                disabled={busy}
                onClick={() => setSelected(id)}
              >
                {index + 1}. {t(`guid.product.workflow.stages.${id}`)} ·{' '}
                {t(`guid.product.workflow.statuses.${workflow.stages[id].status}`)}
              </Button>
            ))}
          </div>
        </>
      )}
      {workflow.current_stage === 'completed' && <p role='status'>{t('guid.product.workflow.completed')}</p>}
      {record.workflow_current !== true && (
        <div role='alert' className={styles.notice}>
          <p>{t('guid.product.workflow.changed')}</p>
          {(record.workflow_issues ?? []).map((issue, i) => (
            <p key={i}>{issue}</p>
          ))}
        </div>
      )}
      {active && stage && (
        <>
          <h4>
            {t(`guid.product.workflow.stages.${active}`)} ·{' '}
            {t('guid.product.workflow.attempt', { count: stage.attempt })}
          </h4>
          <p>{t(`guid.product.workflow.hints.${stage.status}`)}</p>
          {stage.feedback && <p className={styles.idea}>{stage.feedback}</p>}
          {!Object.keys(stage.documents).length && <p>{t('guid.product.workflow.noDocuments')}</p>}
          {Object.entries(stage.documents).map(([id, document]) => (
            <DocumentCard
              key={id}
              label={id in DOCUMENT_LABELS ? t(DOCUMENT_LABELS[id as keyof typeof DOCUMENT_LABELS]) : id}
              path={document.path}
              content={document.content}
            />
          ))}
          {stage.bundle && (
            <section>
              <h4>{t('guid.product.workflow.bundle')}</h4>
              {stage.bundle.screenshot && (
                <Button disabled={busy} onClick={() => void viewScreenshot()}>
                  {t('guid.product.workflow.screenshot')}
                </Button>
              )}
              {screenshot.key === key && screenshot.content && (
                <Image
                  src={screenshot.content}
                  alt={t('guid.product.workflow.screenshot')}
                  className={styles.workflowScreenshot}
                />
              )}
              {stage.bundle.instructions && (
                <DocumentCard
                  label={t('guid.product.workflow.instructions')}
                  path={stage.bundle.instructions.path}
                  content={stage.bundle.instructions.content}
                />
              )}
              <table className={styles.workflowChecklist}>
                <thead>
                  <tr>
                    <th>{t('guid.product.workflow.checkItem')}</th>
                    <th>{t('guid.product.workflow.checkResult')}</th>
                    <th>{t('guid.product.workflow.checkReason')}</th>
                  </tr>
                </thead>
                <tbody>
                  {stage.bundle.checklist.map((check) => (
                    <tr key={check.id}>
                      <td>{t(`guid.product.workflow.checks.${check.id}`)}</td>
                      <td>{t(`guid.product.workflow.results.${check.result}`)}</td>
                      <td>{check.reason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          {isCurrent && stage.status === 'pending' && (
            <div className={styles.confirmRow}>
              {active === 'deployment' && (
                <Checkbox checked={deployment === key} onChange={(checked) => setDeployment(checked ? key : null)}>
                  {t('guid.product.workflow.deploymentConsent')}
                </Checkbox>
              )}
              <Button
                type='primary'
                loading={busy}
                disabled={!canStart || (active === 'deployment' && deployment !== key)}
                onClick={() => void act('start')}
              >
                {t(active === 'deployment' ? 'guid.product.workflow.startDeployment' : 'guid.product.workflow.start')}
              </Button>
            </div>
          )}
          {isCurrent && stage.status === 'review' && (
            <div className={styles.confirmRow}>
              <Checkbox
                checked={reviewed === key}
                disabled={busy || !canApprove}
                onChange={(checked) => setReviewed(checked ? key : null)}
              >
                {t(
                  active === 'technical' ? 'guid.product.workflow.reviewedTechnical' : 'guid.product.workflow.reviewed'
                )}
              </Checkbox>
              <Button
                type='primary'
                loading={busy}
                disabled={!canApprove || reviewed !== key}
                onClick={() => void act('approve')}
              >
                {t('guid.product.workflow.approve')}
              </Button>
            </div>
          )}
          {((isCurrent && stage.status === 'review') || canReopen) && (
            <div className={styles.workflowFeedback}>
              <label htmlFor='product-workflow-reason'>{t('guid.product.workflow.reason')}</label>
              <Input.TextArea
                id='product-workflow-reason'
                value={explanation}
                maxLength={2000}
                disabled={busy}
                onChange={(value) => setReason({ key, text: value })}
              />
              <p className={styles.muted}>{t('guid.product.workflow.reopenHint')}</p>
              <div className={styles.confirmRow}>
                {isCurrent && stage.status === 'review' && (
                  <Button disabled={busy || !explanation.trim()} onClick={() => void act('reject')}>
                    {t('guid.product.workflow.reject')}
                  </Button>
                )}
                {canReopen && (
                  <Button disabled={busy || !explanation.trim()} onClick={() => void act('reopen')}>
                    {t('guid.product.workflow.reopen')}
                  </Button>
                )}
              </div>
            </div>
          )}
          {stage.approved_at && (
            <p className={styles.muted}>
              {t('guid.product.workflow.approvedAt', { time: new Date(stage.approved_at).toLocaleString() })}
            </p>
          )}
        </>
      )}
    </section>
  );
};

export default ProductWorkflow;
