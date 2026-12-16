import { Button, Checkbox, Message, Modal, Spin, Tabs, Tag } from '@arco-design/web-react';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import useSWR from 'swr';
import { ipcBridge } from '@/common';
import type { ProductRecord } from '@/common/types/project';
import { PreviewProvider } from '@/renderer/pages/conversation/Preview';
import DocumentCard from './DocumentCard';
import ProductDeliverables from './ProductDeliverables';
import ProductWorkflow from './ProductWorkflow';
import styles from './ProductFlow.module.css';

export function productStage(
  record?: ProductRecord
): 'untracked' | 'discovery' | 'changed' | 'review' | 'ready' | 'developing' | 'blocked' | 'acceptance' {
  if (!record?.version) return 'untracked';
  if (!record.spec) return 'discovery';
  if (!record.spec_current) return 'changed';
  if (record.confirmed_version !== record.version) return 'review';
  const latest = new Map(
    (record.evidence ?? []).filter((item) => item.version === record.version).map((item) => [item.kind, item])
  );
  if ([...latest.values()].some((item) => item.status === 'failed')) return 'blocked';
  if (
    ['test', 'preview', 'model'].every((kind) => latest.get(kind as 'test' | 'preview' | 'model')?.status === 'passed')
  )
    return 'acceptance';
  if (latest.size || (record.phase?.version === record.version && record.phase.value === 'developing'))
    return 'developing';
  return 'ready';
}

const ProductProgress: React.FC<{
  workspace: string;
  onClose: () => void;
  onPlan: () => void;
  defaultTab?: 'progress' | 'files';
}> = ({ workspace, defaultTab = 'progress', onClose, onPlan }) => {
  const { t } = useTranslation();
  const { data, error, isLoading, mutate } = useSWR(
    ['product-record', workspace],
    () => ipcBridge.product.status.invoke({ workspace }),
    { refreshInterval: 5000 }
  );
  const [reviewedVersion, setReviewedVersion] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const stage = productStage(data);
  const scrollRef = useRef<HTMLDivElement>(null);
  // Section jumps: only offer a target that exists in the current tab.
  const sectionNav = useMemo(() => {
    if (!data) return [] as { key: string; label: string }[];
    const items: { key: string; label: string }[] = [];
    if (data.workflow) items.push({ key: 'workflow', label: t('guid.product.workflow.title') });
    else if (data.spec) items.push({ key: 'documents', label: t('guid.workbench.filters.documents') });
    if (Object.keys(data.decisions ?? {}).length > 0)
      items.push({ key: 'decisions', label: t('guid.product.decisions') });
    items.push({ key: 'evidence', label: t('guid.product.evidence') });
    return items;
  }, [data, t]);
  const jumpToSection = useCallback((key: string) => {
    const container = scrollRef.current;
    const target = container?.querySelector<HTMLElement>(`[data-section="${key}"]`);
    if (!container || !target || typeof container.scrollTo !== 'function') return;
    const top = target.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop;
    container.scrollTo({ top, behavior: 'smooth' });
  }, []);
  const confirm = async () => {
    if (!data?.version || reviewedVersion !== data.version) return;
    setConfirming(true);
    try {
      await ipcBridge.product.confirm.invoke({ workspace, version: data.version });
      setReviewedVersion(null);
      await mutate();
      Message.success(t('guid.product.confirmed'));
    } catch {
      setReviewedVersion(null);
      Message.error(t('guid.product.confirmError'));
      await mutate();
    } finally {
      setConfirming(false);
    }
  };
  return (
    <Modal
      visible
      title={t('guid.product.progress')}
      onCancel={onClose}
      footer={null}
      className={styles.progressModal}
      unmountOnExit
    >
      <div className={styles.projectPath}>{workspace}</div>
      <Tabs defaultActiveTab={defaultTab}>
        <Tabs.TabPane key='progress' title={t('guid.product.progressTab')}>
          <div className={styles.progressFrame}>
            {/* Stays put while the body scrolls: a long document must not push
                the project name and stage away. */}
            <div className={styles.statusHeading}>
              <strong>{data?.title || workspace.split(/[\\/]/).pop()}</strong>
              {!data?.workflow && <Tag>{t(`guid.product.stages.${stage}`)}</Tag>}
              <Button type='text' size='small' onClick={() => void mutate()}>
                {t('guid.workbench.refresh')}
              </Button>
            </div>
            {sectionNav.length > 1 && (
              <nav className={styles.sectionNav} aria-label={t('guid.product.sectionNav')}>
                {sectionNav.map((item) => (
                  <button
                    key={item.key}
                    type='button'
                    className={styles.sectionLink}
                    onClick={() => jumpToSection(item.key)}
                  >
                    {item.label}
                  </button>
                ))}
              </nav>
            )}
            <div ref={scrollRef} className={styles.progressBody} data-testid='product-progress-scroll'>
              <Spin loading={isLoading} className={styles.progressSpin}>
                {error ? (
                  <div role='alert'>
                    {t('guid.product.loadError')}{' '}
                    <Button onClick={() => void mutate()}>{t('guid.workbench.retry')}</Button>
                  </div>
                ) : (
                  <>
                    {!data?.workflow && <p>{t(`guid.product.stageHints.${stage}`)}</p>}
                    {data?.idea && <p className={styles.idea}>{data.idea}</p>}
                    {data && (
                      <div data-section='workflow'>
                        <ProductWorkflow
                          key={workspace}
                          workspace={workspace}
                          record={data}
                          onChange={(record) => void mutate(record, { revalidate: false })}
                          onRefresh={async () => {
                            await mutate();
                          }}
                        />
                      </div>
                    )}
                    {!data?.workflow &&
                      (data?.spec ? (
                        <div data-section='documents'>
                          <h3>{t('guid.product.version', { version: data.version })}</h3>
                          {(['prd', 'acceptance'] as const).map((key) => (
                            <DocumentCard
                              key={key}
                              label={t(`guid.product.documents.${key}`)}
                              path={data.spec?.[key]?.path}
                              content={data.spec?.[key]?.content}
                            />
                          ))}
                          {stage === 'review' && (
                            <div className={styles.confirmRow}>
                              <Checkbox
                                checked={reviewedVersion === data.version}
                                onChange={(checked) => setReviewedVersion(checked ? data.version! : null)}
                              >
                                {t('guid.product.reviewed')}
                              </Checkbox>
                              <Button
                                type='primary'
                                disabled={reviewedVersion !== data.version}
                                loading={confirming}
                                onClick={() => void confirm()}
                              >
                                {t('guid.product.confirmVersion')}
                              </Button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <Button onClick={onPlan}>{t('guid.product.startPlanning')}</Button>
                      ))}
                    {Object.keys(data?.decisions ?? {}).length > 0 && (
                      <section data-section='decisions'>
                        <h3>{t('guid.product.decisions')}</h3>
                        <dl>
                          {Object.entries(data?.decisions ?? {}).map(([key, value]) => (
                            <div key={key}>
                              <dt>{key}</dt>
                              <dd>
                                {value.value}
                                <small className={styles.source}>{value.source}</small>
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </section>
                    )}
                    <section data-section='evidence'>
                      <h3>{t('guid.product.evidence')}</h3>
                      <p className={styles.muted}>{t('guid.product.evidenceHint')}</p>
                      {(data?.evidence ?? []).filter((item) => item.version === data?.version).length ? (
                        (data?.evidence ?? [])
                          .filter((item) => item.version === data?.version)
                          .map((item, index) => (
                            <div key={`${item.at}-${index}`} className={styles.evidence}>
                              <strong>{t(`guid.product.kinds.${item.kind}`)}</strong>
                              <Tag>{t(`guid.product.results.${item.status}`)}</Tag>
                              {data?.workflow && (
                                <small>
                                  {item.stage
                                    ? `${t(`guid.product.workflow.stages.${item.stage}`)} · ${t('guid.product.workflow.attempt', { count: item.attempt ?? 1 })}`
                                    : t('guid.product.workflow.legacyEvidence')}
                                </small>
                              )}
                              <time>{new Date(item.at).toLocaleString()}</time>
                              <p>{item.detail}</p>
                            </div>
                          ))
                      ) : (
                        <p>{t('guid.product.noEvidence')}</p>
                      )}
                    </section>
                  </>
                )}
              </Spin>
            </div>
          </div>
        </Tabs.TabPane>
        <Tabs.TabPane key='files' title={t('guid.workbench.deliverables')}>
          <PreviewProvider>
            <ProductDeliverables workspace={workspace} onChooseWorkspace={onClose} />
          </PreviewProvider>
        </Tabs.TabPane>
      </Tabs>
    </Modal>
  );
};
export default ProductProgress;
