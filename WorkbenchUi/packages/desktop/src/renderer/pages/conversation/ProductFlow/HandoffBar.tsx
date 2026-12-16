/**
 * Product hand-off for free-form chats.
 *
 * A chat started from 「即时任务」 has no stage and no project, so the three
 * product entries are unreachable from it. This module turns what the chat
 * already produced into a file inside a project, and lets the next role read it
 * — rather than pasting a transcript into the send box.
 *
 * Design rules, in order of importance:
 *  1. The hand-off is a *file*, not a prompt. A prompt dies with the turn; a file
 *     is read by every later role.
 *  2. The prompt only says where the file is and what that role should do with
 *     it. It never describes the content: the chat may be about anything, and any
 *     description ("competitor findings") is a guess that can be wrong.
 *  3. The entry is optional. It lives in the send box's tool cluster at rest and
 *     only claims a row when opened.
 */
import { ipcBridge } from '@/common';
import type { TMessage } from '@/common/chat/chatLib';
import { addRecentWorkspace, getRecentWorkspaces } from '@/renderer/components/workspace';
import { useMessageList } from '@renderer/pages/conversation/Messages/hooks';
import { getChatSurfaceWidthClass } from '@renderer/pages/conversation/utils/chatSurfaceWidth';
import type { ProjectLocationMode } from '@renderer/pages/guid/ProductWorkbench/projectLocation';
import {
  folderName,
  projectNameError,
  projectPath,
  wouldNestSameName,
} from '@renderer/pages/guid/ProductWorkbench/projectLocation';
import { Button, Input, Message, Modal, Radio, Tooltip } from '@arco-design/web-react';
import { ArrowRightUp, FolderOpen } from '@icon-park/react';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

/** Conversations that already belong to a product stage keep the flow bar. */
const PRODUCT_ROLE_IDS = new Set(['product-analyst', 'product-manager', 'product-developer']);

/**
 * Written to the project root: neutral, because the chat may be about anything.
 * Not `handoff.md` — that name already means the research closeout hand-off.
 */
export const HANDOFF_FILE = 'chat-handoff.md';

const PARENT_KEY = 'product.handoff.parent';
const MAX_ANSWER = 4000;
const MAX_REQUEST = 1200;

export type HandoffContent = { request: string; answer: string };

function clip(text: string, max: number): string {
  const trimmed = text.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max)}…` : trimmed;
}

function textOf(message: TMessage): string {
  const value = (message as { content?: { content?: unknown } }).content?.content;
  return typeof value === 'string' ? value.trim() : '';
}

/** First request plus the latest answer — raw material, not a summary. */
export function collectHandoff(messages: readonly TMessage[]): HandoffContent {
  const texts = messages.filter((m) => m.type === 'text');
  const request = texts.find((m) => m.position === 'right' && textOf(m));
  let answer: TMessage | undefined;
  for (let i = texts.length - 1; i >= 0; i -= 1) {
    const m = texts[i];
    if (m.position === 'left' && textOf(m)) {
      answer = m;
      break;
    }
  }
  return {
    request: request ? clip(textOf(request), MAX_REQUEST) : '',
    answer: answer ? clip(textOf(answer), MAX_ANSWER) : '',
  };
}

/**
 * A workspace counts as a product project when the state endpoint answers with a
 * record. Any error means "not a project yet", which is the safe direction: we
 * then offer to create one.
 */
async function isProductProject(workspace: string): Promise<boolean> {
  try {
    const record = await ipcBridge.product.status.invoke({ workspace });
    return Boolean(record);
  } catch {
    return false;
  }
}

/** Returns null when this chat has nothing to hand over, or already has a stage. */
export function useHandoff(workspace?: string, role?: string): HandoffContent | null {
  const messages = useMessageList();
  const content = useMemo(() => collectHandoff(messages), [messages]);
  if (!workspace) return null;
  if (role && PRODUCT_ROLE_IDS.has(role)) return null;
  if (!content.answer) return null;
  return content;
}

/** At-rest state: one small button in the send box's right-hand tool cluster. */
export const HandoffTrigger: React.FC<{ open: boolean; onToggle: () => void }> = ({ open, onToggle }) => {
  const { t } = useTranslation();
  return (
    <Button
      type='text'
      size='mini'
      onClick={onToggle}
      aria-expanded={open}
      data-testid='conversation-handoff-trigger'
      className={`px-6px shrink-0 ${open ? 'text-t-primary' : 'text-t-tertiary'}`}
      title={t('conversation.handoff.triggerHint')}
    >
      <ArrowRightUp size={14} />
      <span className='ml-2px'>{t('conversation.handoff.trigger')}</span>
    </Button>
  );
};

type Stage = 'product-analyst' | 'product-manager';

const HandoffPanel: React.FC<{
  open: boolean;
  onClose: () => void;
  workspace: string;
  content: HandoffContent;
}> = ({ open, onClose, workspace, content }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [stage, setStage] = useState<Stage>('product-analyst');
  const [name, setName] = useState('');
  const [parent, setParent] = useState('');
  // Same two readings of "choose a folder" as the home-page dialog; see
  // `projectLocation.ts`. Both screens must agree, or the nesting surprise just
  // moves to whichever one was left alone.
  const [locationMode, setLocationMode] = useState<ProjectLocationMode>('sub-folder');
  const [creating, setCreating] = useState(false);
  const [checking, setChecking] = useState<Stage | null>(null);

  if (!open) return null;

  // Raw material for the next role, with its provenance stated up front. Whether
  // it is "competitor research" or "a copy draft" is for the reader to decide.
  const fileBody = [
    `# ${t('conversation.handoff.fileTitle')}`,
    '',
    `- ${t('conversation.handoff.fileSource')}`,
    `- ${t('conversation.handoff.fileTime')}: ${new Date().toLocaleString()}`,
    `- ${t('conversation.handoff.fileStatus')}`,
    '',
    content.request ? `## ${t('conversation.handoff.fileRequest')}\n\n${content.request}\n` : '',
    `## ${t('conversation.handoff.fileAnswer')}\n\n${content.answer}\n`,
  ]
    .filter(Boolean)
    .join('\n');

  const go = (target: string, nextWorkspace: string) => {
    addRecentWorkspace(nextWorkspace);
    void navigate('/guid', {
      state: {
        workspace: nextWorkspace,
        selectedAssistantId: target,
        resetAssistant: true,
        // No prompt is typed for the user. The hand-off file above is the
        // input, and the role's own rules say to read it.
      },
    });
  };

  const writeAndGo = async (target: Stage, targetWorkspace: string) => {
    try {
      const ok = await ipcBridge.fs.writeFile.invoke({
        path: `${targetWorkspace.replace(/[\\/]+$/, '')}/${HANDOFF_FILE}`,
        data: fileBody,
        workspace: targetWorkspace,
      });
      if (!ok) throw new Error('write returned false');
    } catch {
      // Losing the file silently is worse than stopping: the next role would open
      // a project whose hand-off does not exist.
      Message.error(t('conversation.handoff.writeFailed'));
      return;
    }
    go(target, targetWorkspace);
  };

  const begin = async (target: Stage) => {
    setChecking(target);
    try {
      if (await isProductProject(workspace)) {
        await writeAndGo(target, workspace);
        return;
      }
      // Folder names may not carry separators or line breaks; the first sentence
      // of a chat usually has both.
      setStage(target);
      setName(
        clip(content.request || t('conversation.handoff.defaultName'), 24)
          .replace(/[/\\]/g, '')
          .replace(/\s+/g, ' ')
          .trim()
      );
      setParent(getRecentWorkspaces()[0] ?? '');
      setDialogOpen(true);
    } finally {
      setChecking(null);
    }
  };

  const browse = async () => {
    const dirs = await ipcBridge.dialog.showOpen.invoke({ properties: ['openDirectory', 'createDirectory'] });
    if (dirs?.[0]) {
      setParent(dirs[0]);
      if (folderName(dirs[0]) === name.trim()) setLocationMode('in-place');
    }
  };

  const nameErrorKey = projectNameError(name, locationMode);
  const targetPath = projectPath(parent, name, locationMode);
  const nestsSameName = wouldNestSameName(parent, name, locationMode);

  const create = async () => {
    setCreating(true);
    try {
      const created = await ipcBridge.product.create.invoke({
        parent,
        name: name.trim(),
        idea: content.request || name.trim(),
        in_place: locationMode === 'in-place',
      });
      try {
        localStorage.setItem(PARENT_KEY, parent);
      } catch {
        /* private mode: the folder is remembered only for this session */
      }
      setDialogOpen(false);
      await writeAndGo(stage, created.workspace);
    } catch {
      Message.error(t('conversation.handoff.createError'));
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <div
        data-testid='conversation-handoff-bar'
        className={`${getChatSurfaceWidthClass()} shrink-0 border-t border-solid border-3 border-s-0 border-e-0 border-b-0 py-6px`}
      >
        <div className='flex items-center gap-8px px-8px text-12px text-t-secondary'>
          <ArrowRightUp size={13} className='shrink-0' />
          <span className='shrink-0 font-medium text-t-primary'>{t('conversation.handoff.title')}</span>
          <span className='min-w-0 truncate text-t-tertiary' data-testid='conversation-handoff-detail'>
            {t('conversation.handoff.detail')}
          </span>
          <div className='ms-auto flex shrink-0 gap-6px'>
            <Button
              size='mini'
              type='primary'
              loading={checking === 'product-analyst'}
              onClick={() => void begin('product-analyst')}
              data-testid='handoff-research'
            >
              {t('conversation.handoff.research')}
            </Button>
            <Button
              size='mini'
              loading={checking === 'product-manager'}
              onClick={() => void begin('product-manager')}
              data-testid='handoff-plan'
            >
              {t('conversation.handoff.plan')}
            </Button>
            <Tooltip content={t('conversation.handoff.developLocked')}>
              <Button size='mini' disabled data-testid='handoff-develop'>
                {t('conversation.handoff.develop')}
              </Button>
            </Tooltip>
            <Button
              size='mini'
              type='text'
              onClick={onClose}
              title={t('conversation.handoff.collapse')}
              data-testid='handoff-close'
            >
              ✕
            </Button>
          </div>
        </div>
      </div>
      <Modal
        visible={dialogOpen}
        title={t('conversation.handoff.dialogTitle')}
        onCancel={() => !creating && setDialogOpen(false)}
        onOk={() => void create()}
        confirmLoading={creating}
        okText={t('conversation.handoff.confirm')}
        okButtonProps={{ disabled: !parent || nameErrorKey !== null }}
        unmountOnExit
      >
        <div className='flex flex-col gap-10px'>
          <p className='text-12px text-t-tertiary m-0'>{t('conversation.handoff.note')}</p>
          <label htmlFor='handoff-name'>{t('conversation.handoff.projectName')}</label>
          <Input id='handoff-name' value={name} maxLength={60} onChange={setName} />
          {nameErrorKey && <small className='text-12px text-warning-6'>{t(nameErrorKey)}</small>}
          <span>{t('conversation.handoff.parentFolder')}</span>
          <Button onClick={() => void browse()} icon={<FolderOpen size={16} />}>
            {parent || t('conversation.handoff.chooseFolder')}
          </Button>
          <Radio.Group
            value={locationMode}
            onChange={(value: ProjectLocationMode) => setLocationMode(value)}
            direction='vertical'
          >
            <Radio value='in-place'>{t('guid.product.useChosenFolder')}</Radio>
            <Radio value='sub-folder'>{t('guid.product.createSubfolder')}</Radio>
          </Radio.Group>
          {targetPath && (
            <p className='m-0 text-12px text-t-tertiary' data-testid='handoff-target-path'>
              {t('guid.product.targetPath')}
              <code className='ms-4px break-all text-t-primary'>{targetPath}</code>
            </p>
          )}
          {nestsSameName && (
            <small className='text-12px text-warning-6' data-testid='handoff-nesting-warning'>
              {t('guid.product.sameNameWarning', { name: folderName(parent) })}
            </small>
          )}
        </div>
      </Modal>
    </>
  );
};

export default HandoffPanel;
