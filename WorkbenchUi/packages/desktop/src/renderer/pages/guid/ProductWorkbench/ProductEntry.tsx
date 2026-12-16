import { Button, Dropdown, Input, Menu, Message, Modal, Radio } from '@arco-design/web-react';
import { Code, FolderOpen, Lightning, Notes, Plus, Search, SettingTwo } from '@icon-park/react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { ipcBridge } from '@/common';
import { isBackendHttpError } from '@/common/adapter/httpBridge';
import { useConversationHistoryContext } from '@/renderer/hooks/context/ConversationHistoryContext';
import ProductProgress from './ProductProgress';
import ProductResearch from './ProductResearch';
import type { ProductRoleState } from './productFlowState';
import type { ProjectLocationMode } from './projectLocation';
import { folderName, projectNameError, projectPath, suggestProjectName, wouldNestSameName } from './projectLocation';
import { resolveProductRoleHintKey } from './roleHints';
import styles from './ProductFlow.module.css';

const ROLE_STATE_COLOR: Record<ProductRoleState, string> = {
  todo: 'var(--color-fill-3)',
  active: 'var(--color-primary)',
  done: 'var(--color-success)',
  locked: 'var(--color-text-4)',
};

/** One entry in the "continue project" dropdown, mirroring a sidebar project folder. */
type ProjectEntry = {
  workspace: string;
  name: string;
  conversationCount: number;
};

/**
 * The three ordered roles. Kept as data so the row can be rendered with one
 * uniform cell shape — the layout is a grid, and a role that renders a status
 * dot vs. one that does not would otherwise make the cells uneven.
 */
const PRODUCT_ROLES = [
  { id: 'product-analyst', labelKey: 'guid.product.research.role', Icon: Search },
  { id: 'product-manager', labelKey: 'guid.product.planRole', Icon: Notes },
  { id: 'product-developer', labelKey: 'guid.product.buildRole', Icon: Code },
] as const;

export const ProductRoles: React.FC<{
  selected: string | null;
  available: string[];
  onSelect: (id: string) => void;
  /**
   * Per-role progress dot. The three buttons read as three equal choices today,
   * which hides the fact that they are ordered steps — a locked developer role
   * and a finished analyst role look identical.
   */
  states?: Partial<Record<string, ProductRoleState>>;
  /** Opens the free-form agent picker. Absent when that entry is unavailable. */
  onInstant?: () => void;
  instantActive?: boolean;
}> = ({ selected, available, onSelect, states, onInstant, instantActive }) => {
  const { t } = useTranslation();
  return (
    <div className={styles.roles}>
      <div className={styles.roleGroup}>
        {PRODUCT_ROLES.map(({ id, labelKey, Icon }) => {
          const state = states?.[id];
          return (
            <Button
              key={id}
              type='text'
              disabled={!available.includes(id)}
              aria-pressed={selected === id}
              className={selected === id ? styles.activeRole : ''}
              title={state ? t(`guid.product.roleState.${state}`) : undefined}
              onClick={() => onSelect(id)}
            >
              <Icon size={17} />
              {t(labelKey)}
              {/* Always rendered, transparent when there is no state, so the four
                  cells stay the same width whether a dot is present or not. */}
              <span
                aria-hidden='true'
                data-testid={state ? `product-role-state-${id}` : undefined}
                data-state={state}
                className='ms-4px inline-block size-6px shrink-0 rd-full align-middle'
                style={{ background: state ? ROLE_STATE_COLOR[state] : 'transparent' }}
              />
            </Button>
          );
        })}
        {onInstant && (
          <Button
            type='text'
            aria-pressed={instantActive === true}
            className={instantActive ? styles.activeRole : ''}
            title={t('guid.product.instantHint')}
            onClick={onInstant}
          >
            <Lightning size={17} />
            {t('guid.product.instantTask')}
            <span aria-hidden='true' className='ms-4px inline-block size-6px shrink-0' />
          </Button>
        )}
      </div>
    </div>
  );
};

const ProductEntry: React.FC<{
  workspace: string;
  onSelect: (path: string) => void;
  onPlan: (workspace?: string) => void;
  selectedRole?: string | null;
  onResearchDraft?: (role: 'product-analyst' | 'product-manager') => void;
  /**
   * Arrived from a "go close out research" affordance: open the panel instead of
   * leaving the user on a page that only mentions it.
   */
  autoOpenResearch?: boolean;
  /** Arrived from a "go review" affordance: approval lives in the progress panel. */
  autoOpenProgress?: boolean;
  /** Home-page input: the project's brief, and the default folder name. */
  intent?: string;
}> = ({ workspace, onSelect, onPlan, selectedRole, onResearchDraft, autoOpenResearch, autoOpenProgress, intent }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [researchOpen, setResearchOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [progressTab, setProgressTab] = useState<'progress' | 'files'>('progress');
  const [progressOpen, setProgressOpen] = useState(false);
  const [parent, setParent] = useState('');
  const [name, setName] = useState('');
  // Sub-folder stays the default so the familiar "pick a home for it" flow is
  // unchanged; picking a folder that already carries the project's name flips
  // it, because that is the one case where the default is almost certainly wrong.
  const [locationMode, setLocationMode] = useState<ProjectLocationMode>('sub-folder');
  const [creating, setCreating] = useState(false);
  // `onResearchDraft` arrives as an inline arrow from GuidPage, so its identity
  // changes on every parent render — the typewriter placeholder alone re-renders
  // constantly. Keeping it in the dependency list made this effect re-run while
  // the panel was open, so clicking × closed it and the next render reopened it.
  // Hold the callback in a ref and depend only on the two values that actually
  // mean "open the panel on arrival".
  const onResearchDraftRef = useRef(onResearchDraft);
  onResearchDraftRef.current = onResearchDraft;
  const canDraft = Boolean(onResearchDraft);
  useEffect(() => {
    if (autoOpenResearch && workspace && onResearchDraftRef.current) setResearchOpen(true);
  }, [autoOpenResearch, workspace, canDraft]);
  useEffect(() => {
    if (!autoOpenProgress || !workspace) return;
    setProgressTab('progress');
    setProgressOpen(true);
  }, [autoOpenProgress, workspace]);
  /**
   * Scope is a human decision, but it used to live only inside the research
   * panel — so picking the 拆解 role dropped the user straight into a chat that
   * researched whatever it liked. Open the panel once per project when that
   * role is chosen and the project has no references yet; the first screen is
   * then "what to look at", not an empty chat.
   */
  const scopeAskedFor = useRef('');
  const previousRole = useRef<string | null>(selectedRole ?? null);
  useEffect(() => {
    const previous = previousRole.current;
    previousRole.current = selectedRole ?? null;
    if (!workspace || !canDraft || autoOpenResearch) return;
    if (previous === selectedRole || selectedRole !== 'product-analyst') return;
    if (scopeAskedFor.current === workspace) return;
    scopeAskedFor.current = workspace;
    void ipcBridge.product.researchStatus
      .invoke({ workspace })
      .then((store) => {
        if (!store.references?.length) setResearchOpen(true);
      })
      .catch(() => {
        // A project without readable research simply falls back to the chat.
      });
  }, [selectedRole, workspace, canDraft, autoOpenResearch]);
  const select = (path: string) => {
    onSelect(path);
  };
  const browse = async (forParent = false) => {
    try {
      const dirs = await ipcBridge.dialog.showOpen.invoke({ properties: ['openDirectory', 'createDirectory'] });
      if (dirs?.[0]) {
        if (forParent) {
          setParent(dirs[0]);
          // The picker lets people create the folder on the spot, and most do.
          // Keeping the sub-folder default there is how `写作/写作` happened.
          if (folderName(dirs[0]) === name.trim()) setLocationMode('in-place');
        } else select(dirs[0]);
      }
    } catch {
      Message.error(t('guid.workbench.projectError'));
    }
  };
  const nameErrorKey = projectNameError(name, locationMode);
  const targetPath = projectPath(parent, name, locationMode);
  const nestsSameName = wouldNestSameName(parent, name, locationMode);
  const create = async () => {
    setCreating(true);
    try {
      // The idea already lives in the home input — asking for it again in a modal
      // made the user type the same sentence twice. Whatever is in the box is the
      // brief; an empty box is legitimate (the project starts blank and the first
      // chat fills it in).
      const result = await ipcBridge.product.create.invoke({
        parent,
        name: name.trim(),
        idea: intent?.trim() ?? '',
        in_place: locationMode === 'in-place',
      });
      select(result.workspace);
      onPlan(result.workspace);
      setCreateOpen(false);
      setName('');
      Message.success(t('guid.product.created'));
    } catch (error) {
      // "This folder is already a project" is the one failure the in-place mode
      // introduces, and it has a different fix than the generic message implies
      // (open it, do not rename it), so it is worth telling apart.
      const reason = isBackendHttpError(error) ? error.backendMessage : '';
      Message.error(
        reason.includes('already a project') ? t('guid.product.alreadyProject') : t('guid.product.createError')
      );
    } finally {
      setCreating(false);
    }
  };
  // "Continue project" reads the same grouped history as the sidebar's Projects
  // section, instead of a localStorage cache of recently picked folders. That
  // cache drifted from the sidebar: deleting a project left it behind, and the
  // sidebar's archive action never touched it. One shared source means the two
  // lists cannot disagree — archiving a project removes it here with no extra
  // bookkeeping.
  const { groupedHistory } = useConversationHistoryContext();
  const projects = useMemo(() => {
    const seen = new Set<string>();
    const list: ProjectEntry[] = [];
    for (const section of groupedHistory.timelineSections) {
      for (const item of section.items) {
        const group = item.workspaceGroup;
        if (item.type !== 'workspace' || !group || seen.has(group.workspace)) continue;
        seen.add(group.workspace);
        list.push({
          workspace: group.workspace,
          name: group.display_name,
          conversationCount: group.conversations.length,
        });
      }
    }
    return list;
  }, [groupedHistory]);
  // 三个产品角色都必须有一行提示：这一行在页脚里占固定高度，若只有部分角色渲染，
  // 切换角色时输入卡会忽高忽低，而首页是垂直居中的（`.guidContainer`
  // justify-content: center），整块内容就会跟着上下跳。
  const roleHintKey = resolveProductRoleHintKey(selectedRole, Boolean(workspace));
  return (
    <>
      <div className={styles.projectFooter}>
        <div className={styles.projectBar}>
          <div className={styles.projectActions}>
            <Button
              type='text'
              size='small'
              className={styles.projectAction}
              icon={<Plus size={15} />}
              onClick={() => {
                // Seed the folder name from the home input so the dialog only asks
                // for what it uniquely knows: where to put the folder.
                if (!name.trim() && intent?.trim()) setName(suggestProjectName(intent));
                setCreateOpen(true);
              }}
            >
              {t('guid.product.newProject')}
            </Button>
            <Dropdown
              trigger='click'
              droplist={
                <Menu>
                  {projects.map((project) => (
                    <Menu.Item key={project.workspace} onClick={() => select(project.workspace)}>
                      {project.name}
                      <span className={styles.recentPath}>{project.workspace}</span>
                    </Menu.Item>
                  ))}
                  {projects.length === 0 && (
                    <Menu.Item key='empty' disabled>
                      {t('guid.product.noProjects')}
                    </Menu.Item>
                  )}
                  <Menu.Item key='browse' onClick={() => void browse()}>
                    {t('guid.product.openFolder')}
                  </Menu.Item>
                </Menu>
              }
            >
              <Button
                type='text'
                size='small'
                className={styles.projectAction}
                icon={<FolderOpen size={15} />}
                title={workspace || undefined}
              >
                {workspace ? workspace.split(/[\\/]/).pop() : t('guid.product.continueProject')}
              </Button>
            </Dropdown>
          </div>
          <div className={styles.projectSecondaryActions}>
            {onResearchDraft && (
              <Button
                type='text'
                size='small'
                className={styles.researchAction}
                icon={<Search size={14} />}
                disabled={!workspace}
                onClick={() => setResearchOpen(true)}
                title={!workspace ? t('guid.product.research.chooseProject') : undefined}
              >
                {t('guid.product.research.open')}
              </Button>
            )}
            {workspace && (
              <Button
                type='text'
                size='small'
                onClick={() => {
                  setProgressTab('progress');
                  setProgressOpen(true);
                }}
              >
                {t('guid.product.progress')}
              </Button>
            )}
            {/* Engine settings lives down here rather than on the role strip: in
                the strip it sat outside the centred group and pushed the whole
                row's visual centre ~80px right of the input box below it. */}
            <Button
              type='text'
              size='small'
              icon={<SettingTwo size={14} />}
              onClick={() =>
                void navigate('/assistants', {
                  state: { openAssistantEditor: true, openAssistantId: selectedRole || 'product-manager' },
                })
              }
            >
              {t('guid.product.engineSettings')}
            </Button>
          </div>
        </div>
        {roleHintKey && (
          <p className={styles.projectHint} data-testid='product-role-hint'>
            {t(roleHintKey)}
          </p>
        )}
      </div>
      {researchOpen && workspace && onResearchDraft && (
        <ProductResearch
          key={workspace}
          workspace={workspace}
          initialQuestion={intent}
          onFiles={() => {
            setResearchOpen(false);
            setProgressTab('files');
            setProgressOpen(true);
          }}
          onClose={() => setResearchOpen(false)}
          onDraft={(role) => {
            onResearchDraft(role);
            setResearchOpen(false);
          }}
        />
      )}
      <Modal
        visible={createOpen}
        title={t('guid.product.newProject')}
        onCancel={() => !creating && setCreateOpen(false)}
        onOk={() => void create()}
        confirmLoading={creating}
        okText={t('guid.product.createAndPlan')}
        okButtonProps={{ disabled: !parent || nameErrorKey !== null }}
        unmountOnExit
      >
        <div className={styles.createForm}>
          <label htmlFor='product-name'>{t('guid.product.projectName')}</label>
          <Input id='product-name' value={name} maxLength={60} onChange={setName} />
          {nameErrorKey && (
            <small className={styles.createWarning} data-testid='product-name-error'>
              {t(nameErrorKey)}
            </small>
          )}
          <span>{t('guid.product.parentFolder')}</span>
          <Button onClick={() => void browse(true)} icon={<FolderOpen size={16} />}>
            {parent || t('guid.product.chooseFolder')}
          </Button>
          <Radio.Group
            value={locationMode}
            onChange={(value: ProjectLocationMode) => setLocationMode(value)}
            direction='vertical'
          >
            <Radio value='in-place'>{t('guid.product.useChosenFolder')}</Radio>
            <Radio value='sub-folder'>{t('guid.product.createSubfolder')}</Radio>
          </Radio.Group>
          <small>{locationMode === 'in-place' ? t('guid.product.inPlaceHint') : t('guid.product.folderHint')}</small>
          {/* The whole point of the fix: never create a folder the user has not
              seen the full path of. */}
          {targetPath && (
            <p className={styles.targetPath} data-testid='product-target-path'>
              <span>{t('guid.product.targetPath')}</span>
              <code>{targetPath}</code>
            </p>
          )}
          {nestsSameName && (
            <small className={styles.createWarning} data-testid='product-nesting-warning'>
              {t('guid.product.sameNameWarning', { name: folderName(parent) })}
            </small>
          )}
        </div>
      </Modal>
      {progressOpen && workspace && (
        <ProductProgress
          key={workspace}
          workspace={workspace}
          defaultTab={progressTab}
          onClose={() => setProgressOpen(false)}
          onPlan={() => {
            setProgressOpen(false);
            onPlan(workspace);
          }}
        />
      )}
    </>
  );
};
export default ProductEntry;
