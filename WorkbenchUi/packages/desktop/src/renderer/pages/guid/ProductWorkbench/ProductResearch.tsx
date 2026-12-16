import { Button, Checkbox, Input, Message, Modal, Select, Spin, Tabs, Tag } from '@arco-design/web-react';
import { FolderOpen } from '@icon-park/react';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import useSWR from 'swr';
import { ipcBridge } from '@/common';
import type { ProductResearch as ResearchStore, ResearchFinding, ResearchReference } from '@/common/types/project';
import {
  buildHandoffMarkdown,
  closeoutBlockers,
  isResearchClosedOut,
  planCloseout,
  summarizeResearch,
} from './productFlowState';
import { hasQuestionPreset, toggleQuestionPreset } from './researchQuestion';
import styles from './ProductFlow.module.css';

const kinds = ['source', 'website', 'app', 'report'] as const;
const selections = ['none', 'candidate', 'adopted', 'deferred', 'rejected'] as const;

/**
 * Question presets per reference kind.
 *
 * This field is required and the agent treats it as the study brief, so a blank
 * box quietly produces a vague report. The presets are scoped by kind because
 * "what to look at" differs completely between a website, a source tree and a
 * shipped app — one shared list would only fit websites.
 *
 * Text lives under `guid.product.research.presets.<kind>.<key>`; the label is
 * what the chip shows, the text is what gets appended to the box.
 */
const questionPresetKeys: Record<ResearchReference['kind'], string[]> = {
  website: ['features', 'flow', 'structure', 'pricing', 'retention'],
  source: ['stack', 'modules', 'model', 'chain', 'extension'],
  app: ['features', 'package', 'storage'],
  report: ['verify', 'gaps'],
};

const ProductResearch: React.FC<{
  workspace: string;
  onClose: () => void;
  onFiles?: () => void;
  /** What the user already typed on the home page — becomes the default brief. */
  initialQuestion?: string;
  onDraft: (role: 'product-analyst' | 'product-manager') => void;
}> = ({ workspace, onClose, onDraft, onFiles, initialQuestion }) => {
  const { t } = useTranslation();
  const { data, error, isLoading, mutate } = useSWR(
    ['product-research', workspace],
    () => ipcBridge.product.researchStatus.invoke({ workspace }),
    { refreshInterval: 5000 }
  );
  const [kind, setKind] = useState<ResearchReference['kind']>('website');
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  // Seeded from the home-page prompt: the user has usually already said what
  // they want looked at, and asking again in a second box reads as make-work.
  // Editable, because the opening message is often broader than one reference.
  const [question, setQuestion] = useState(() => initialQuestion?.trim() ?? '');
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [closeoutBusy, setCloseoutBusy] = useState(false);
  // Adding a reference is the first-run task, not the every-run task. Once the
  // project has results, the panel is opened to review and close them out, so
  // the form collapses behind a button instead of pushing the results down.
  const [addOpen, setAddOpen] = useState(false);
  // Same reasoning one level down: a reference's evidence belongs behind a
  // disclosure. What the closeout screen owes the user is the status of each
  // reference, not fifteen hundred words of implementation detail.
  const [openRefs, setOpenRefs] = useState<string[]>([]);
  const refs = data?.references ?? [];
  const hasRefs = refs.length > 0;
  const allOpen = refs.length > 0 && openRefs.length === refs.length;
  const chosen = refs.filter((ref) => selected.includes(ref.id));
  // "Carry into planning" needs findings the user could act on; probing a
  // reference without conclusions is not a planning input yet.
  const candidates = refs.filter((ref) =>
    (ref.findings ?? []).some((finding) => finding.selection === 'candidate' || finding.selection === 'adopted')
  );
  const summary = summarizeResearch(refs);
  const questionPresets = questionPresetKeys[kind].map((key) => ({
    key,
    label: t(`guid.product.research.presets.${kind}.${key}.label`),
    text: t(`guid.product.research.presets.${kind}.${key}.text`),
  }));
  /**
   * Presets append rather than replace, so several scopes can be combined —
   * clicking one that is already in the box removes it again, which is the only
   * cheap way to undo a misclick without making the user edit the sentence.
   */
  const togglePreset = (text: string) => setQuestion((current) => toggleQuestionPreset(current, text));
  const writeHandoff = async (references: ResearchReference[]): Promise<boolean> => {
    try {
      await ipcBridge.fs.writeFile.invoke({
        path: `${workspace.replace(/[\\/]+$/, '')}/research/handoff.md`,
        data: buildHandoffMarkdown({ workspace, refs: references }),
        workspace,
      });
      return true;
    } catch {
      return false;
    }
  };
  const save = async (reference: ResearchReference): Promise<ResearchStore | null> => {
    setBusy(true);
    try {
      const result = await ipcBridge.product.researchSave.invoke({ workspace, reference });
      await mutate(result, { revalidate: false });
      // Planning reads the file, not this panel: a closed-out store must not drift from it.
      if (isResearchClosedOut(result.references) && !(await writeHandoff(result.references))) {
        Message.warning(t('guid.product.research.handoffStale'));
      }
      return result;
    } catch {
      Message.error(t('guid.product.research.saveError'));
      await mutate();
      return null;
    } finally {
      setBusy(false);
    }
  };
  const add = async () => {
    if (kind === 'website') {
      try {
        const url = new URL(target.trim());
        if (!['http:', 'https:'].includes(url.protocol)) throw new Error('unsupported scheme');
      } catch {
        Message.error(t('guid.product.research.invalidUrl'));
        return;
      }
    }
    const known = new Set(refs.map((ref) => ref.id));
    const saved = await save({
      id: '',
      kind,
      name: name.trim(),
      target: target.trim(),
      question: question.trim(),
      status: 'pending',
      summary: '',
      findings: [],
    });
    if (!saved) return;
    // Pre-select what was just saved: the next click is "开始拆解", and making
    // the user find the new row and tick it was a step with no decision in it.
    const created = saved.references.find((ref) => !known.has(ref.id));
    if (created) setSelected((ids) => (ids.includes(created.id) ? ids : [...ids, created.id]));
    setName('');
    setTarget('');
    setQuestion('');
    setAddOpen(false);
  };
  const browse = async () => {
    try {
      const paths = await ipcBridge.dialog.showOpen.invoke({
        properties: kind === 'source' ? ['openDirectory'] : ['openFile', 'openDirectory'],
      });
      if (paths?.[0]) setTarget(paths[0]);
    } catch {
      Message.error(t('guid.workbench.projectError'));
    }
  };
  const selection = (ref: ResearchReference, finding: ResearchFinding, value: ResearchFinding['selection']) =>
    save({
      ...ref,
      findings: ref.findings.map((item) => (item.id === finding.id ? { ...item, selection: value } : item)),
    });

  /**
   * Close out research and hand it to planning.
   *
   * Closing out is the only place a reference becomes `completed` — the agent
   * leaves them `partial` forever, so without this action the planning step can
   * never tell research finished. It also writes `research/handoff.md`, which is
   * what the planning agent reads. The file goes first: references marked
   * complete with no hand-off would send planning to read a file that is not there.
   */
  const runCloseout = async () => {
    setCloseoutBusy(true);
    try {
      const planned = planCloseout(refs);
      const projected = refs.map((reference) => planned.find((item) => item.id === reference.id) ?? reference);
      if (!(await writeHandoff(projected))) {
        Message.error(t('guid.product.research.handoffFailed'));
        return;
      }
      let latest: ResearchStore = { references: refs };
      for (const reference of planned) {
        // Sequential on purpose: the research store is one locked JSON file, so
        // parallel saves would collide on `.references-lock` and fail as Busy.
        // eslint-disable-next-line no-await-in-loop
        const next = await ipcBridge.product.researchSave.invoke({ workspace, reference });
        latest = next;
      }
      await mutate(latest, { revalidate: false });
      onDraft('product-manager');
    } catch {
      Message.error(t('guid.product.research.closeoutFailed'));
      await mutate();
    } finally {
      setCloseoutBusy(false);
    }
  };
  const blockers = closeoutBlockers(refs);
  const failedCount = refs.filter((reference) => reference.status === 'failed').length;
  const closeoutReady = refs.some((reference) => reference.status === 'partial' || reference.status === 'completed');
  const closeout = () =>
    Modal.confirm({
      title: t('guid.product.research.closeoutTitle'),
      content: [
        t('guid.product.research.closeoutContent', { total: summary.references, adopted: summary.adopted }),
        failedCount ? t('guid.product.research.closeoutFailedNote', { count: failedCount }) : '',
      ]
        .filter(Boolean)
        .join(' '),
      okText: t('guid.product.research.closeoutOk'),
      cancelText: t('common.cancel'),
      onOk: () => runCloseout(),
    });
  // Kept as a value so it can live in two places: first-run puts it at the top
  // (it *is* the task), every later visit puts it behind a button at the bottom.
  const formFields = (
    <div className={styles.createForm}>
      <label htmlFor='research-kind'>{t('guid.product.research.kind')}</label>
      <Select
        id='research-kind'
        aria-label={t('guid.product.research.kind')}
        value={kind}
        onChange={(value: ResearchReference['kind']) => {
          setKind(value);
          setTarget('');
        }}
        options={kinds.map((value) => ({ value, label: t(`guid.product.research.kinds.${value}`) }))}
      />
      <label htmlFor='research-name'>{t('guid.product.research.name')}</label>
      <Input id='research-name' value={name} maxLength={200} onChange={setName} />
      <label htmlFor='research-target'>{t('guid.product.research.target')}</label>
      <Input id='research-target' value={target} maxLength={4000} onChange={setTarget} />
      {kind !== 'website' && (
        <Button onClick={() => void browse()} icon={<FolderOpen size={16} />}>
          {t('guid.product.chooseFolder')}
        </Button>
      )}
      <label htmlFor='research-question'>{t('guid.product.research.question')}</label>
      <div className={styles.presetRow}>
        <span className='text-12px text-t-tertiary'>
          {initialQuestion?.trim()
            ? t('guid.product.research.presets.fromHome')
            : t('guid.product.research.presets.hint')}
        </span>
        {questionPresets.map((preset) => (
          <Button
            key={preset.key}
            size='mini'
            type={hasQuestionPreset(question, preset.text) ? 'primary' : 'secondary'}
            onClick={() => togglePreset(preset.text)}
            data-testid={`research-preset-${preset.key}`}
          >
            {preset.label}
          </Button>
        ))}
      </div>
      <Input.TextArea
        id='research-question'
        value={question}
        maxLength={5000}
        autoSize={{ minRows: 2, maxRows: 6 }}
        onChange={setQuestion}
      />
      <Button
        loading={busy}
        disabled={!!error || !name.trim() || !target.trim() || !question.trim()}
        onClick={() => void add()}
      >
        {t('guid.product.research.add')}
      </Button>
    </div>
  );
  return (
    <Modal
      visible
      title={t('guid.product.research.title')}
      onCancel={onClose}
      footer={null}
      className={styles.progressModal}
      unmountOnExit
    >
      <div className={styles.projectPath}>{workspace}</div>
      <p>{t('guid.product.research.boundary')}</p>
      {onFiles && (
        <Button type='text' onClick={onFiles}>
          {t('guid.workbench.deliverables')}
        </Button>
      )}
      <Tabs defaultActiveTab='references'>
        <Tabs.TabPane key='references' title={t('guid.product.research.references')}>
          <Spin loading={isLoading} className={styles.progressBody}>
            {error ? (
              <div role='alert'>
                {t('guid.product.research.loadError')}{' '}
                <Button onClick={() => void mutate()}>{t('guid.workbench.retry')}</Button>
              </div>
            ) : (
              <>
                {!hasRefs && formFields}
                <div className={styles.confirmRow}>
                  <Button
                    type='primary'
                    disabled={!chosen.length || busy}
                    onClick={() =>
                      onDraft('product-analyst')
                    }
                  >
                    {t('guid.product.research.start')}
                  </Button>
                  <Button
                    disabled={!candidates.length || busy}
                    onClick={() =>
                      onDraft('product-manager')
                    }
                  >
                    {t('guid.product.research.toPlan')}
                  </Button>
                  <Button type='text' onClick={() => void mutate()}>
                    {t('guid.workbench.refresh')}
                  </Button>
                </div>
                <p className={styles.muted}>{t('guid.product.research.draftHint')}</p>
                {!refs.length && <p>{t('guid.product.research.empty')}</p>}
                {refs.length > 1 && (
                  <div className={styles.listHead}>
                    <span className={styles.muted}>{t('guid.product.research.listHint')}</span>
                    <Button
                      type='text'
                      size='mini'
                      onClick={() => setOpenRefs(allOpen ? [] : refs.map((ref) => ref.id))}
                      data-testid='research-toggle-all'
                    >
                      {allOpen ? t('guid.product.research.collapseAll') : t('guid.product.research.expandAll')}
                    </Button>
                  </div>
                )}
                {refs.map((ref) => {
                  const expanded = openRefs.includes(ref.id);
                  return (
                    <section className={styles.document} key={ref.id}>
                      <h4>
                        <Checkbox
                          checked={selected.includes(ref.id)}
                          onChange={(checked) =>
                            setSelected((ids) => (checked ? [...ids, ref.id] : ids.filter((id) => id !== ref.id)))
                          }
                        >
                          {ref.name}
                        </Checkbox>{' '}
                        <Tag>{t(`guid.product.research.status.${ref.status}`)}</Tag>
                        <span className={styles.muted}>
                          {ref.findings.length} {t('guid.product.research.findingsUnit')}
                        </span>
                        <Button
                          type='text'
                          size='mini'
                          className={styles.expandToggle}
                          onClick={() =>
                            setOpenRefs((ids) =>
                              ids.includes(ref.id) ? ids.filter((id) => id !== ref.id) : [...ids, ref.id]
                            )
                          }
                          data-testid={`research-toggle-${ref.id}`}
                        >
                          {expanded ? t('guid.product.research.collapse') : t('guid.product.research.expand')}
                        </Button>
                      </h4>
                      {expanded && (
                        <div className={styles.researchDetail}>
                          <div>
                            {t(`guid.product.research.kinds.${ref.kind}`)} · {ref.target}
                          </div>
                          <p>{ref.question}</p>
                          <p>{ref.summary || t('guid.product.research.noSummary')}</p>
                          {ref.report_path && (
                            <p>
                              {t('guid.product.research.report')}: {ref.report_path}
                            </p>
                          )}
                          {!ref.findings.length && (
                            <p className={styles.muted}>{t('guid.product.research.noFindings')}</p>
                          )}
                          {ref.findings.map((finding) => (
                            <div className={styles.evidence} key={finding.id}>
                              <strong>{finding.title}</strong>
                              <Tag>{t(`guid.product.research.confidence.${finding.confidence}`)}</Tag>
                              <p>{finding.detail}</p>
                              <div>{t('guid.product.research.evidence')}</div>
                              {finding.evidence.length ? (
                                <ul>
                                  {finding.evidence.map((item, i) => (
                                    <li key={i} className={styles.source}>
                                      {item}
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <p className={styles.muted}>{t('guid.product.research.noEvidence')}</p>
                              )}
                              <Select
                                aria-label={`${t('guid.product.research.selection')}: ${finding.title}`}
                                value={finding.selection}
                                disabled={busy}
                                onChange={(value: ResearchFinding['selection']) => void selection(ref, finding, value)}
                                options={selections.map((value) => ({
                                  value,
                                  label: t(`guid.product.research.selections.${value}`),
                                }))}
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  );
                })}
                {hasRefs && (
                  <div className={styles.addMore}>
                    <Button size='mini' onClick={() => setAddOpen((open) => !open)} data-testid='research-add-more'>
                      {addOpen ? t('guid.product.research.collapse') : t('guid.product.research.addMore')}
                    </Button>
                    {addOpen && formFields}
                  </div>
                )}
              </>
            )}
          </Spin>
        </Tabs.TabPane>
        <Tabs.TabPane key='compare' title={t('guid.product.research.compare')}>
          <p>{t('guid.product.research.compareHint')}</p>
          <div className={styles.comparison}>
            <table>
              <thead>
                <tr>
                  <th>{t('guid.product.research.name')}</th>
                  <th>{t('guid.product.research.question')}</th>
                  <th>{t('guid.product.research.findings')}</th>
                </tr>
              </thead>
              <tbody>
                {chosen.map((ref) => (
                  <tr key={ref.id}>
                    <td>{ref.name}</td>
                    <td>{ref.question}</td>
                    <td>
                      {ref.findings.length
                        ? ref.findings.map((finding) => (
                            <p key={finding.id}>
                              <strong>{finding.title}</strong> ·{' '}
                              {t(`guid.product.research.confidence.${finding.confidence}`)}
                              <br />
                              {finding.detail}
                              <br />
                              {finding.evidence.join(' · ') || t('guid.product.research.noEvidence')}
                            </p>
                          ))
                        : t('guid.product.research.noFindings')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {chosen.length < 2 && <p>{t('guid.product.research.chooseCompare')}</p>}
        </Tabs.TabPane>
      </Tabs>
      <div className={styles.confirmRow} data-testid='research-closeout'>
        <span className={styles.muted}>
          {isResearchClosedOut(refs)
            ? t('guid.product.research.closedOut')
            : blockers.length
              ? t('guid.product.research.closeoutBlocked', {
                  count: blockers.length,
                  names: blockers.map((reference) => reference.name).join('、'),
                })
              : t('guid.product.research.closeoutSummary', {
                  completed: summary.completed,
                  total: summary.references,
                  adopted: summary.adopted,
                })}
        </span>
        <Button
          type='primary'
          loading={closeoutBusy}
          disabled={!closeoutReady || blockers.length > 0}
          onClick={closeout}
        >
          {t('guid.product.research.closeoutOk')}
        </Button>
      </div>
    </Modal>
  );
};
export default ProductResearch;
