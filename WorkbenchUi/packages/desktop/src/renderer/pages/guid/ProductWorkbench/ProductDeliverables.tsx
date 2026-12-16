import { Button, Message, Modal, Spin } from '@arco-design/web-react';
import { ArrowRight, FileCode, FileText, FolderOpen, Refresh } from '@icon-park/react';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import useSWR from 'swr';
import { ipcBridge } from '@/common';
import { normalizeEntry } from '@/renderer/components/workspace/webFsPickerUtils';
import type { IDirOrFile } from '@/common/adapter/ipcBridge';
import { localFileRef } from '@/common/types/chatFile';
import { PreviewPanel, usePreviewContext } from '@/renderer/pages/conversation/Preview';
import { getFileTypeInfo } from '@/renderer/utils/file/fileType';
import { resolvePreviewPayload } from '@/renderer/utils/file/previewPayload';
import styles from './ProductWorkbench.module.css';

type DeliverableFilter = 'all' | 'documents' | 'preview';

/** Normalize the actual REST response as well as the desktop directory shape. */
export function normalizeDeliverableEntries(entries: unknown): IDirOrFile[] {
  if (!Array.isArray(entries)) throw new Error('Invalid project directory response');
  return entries.flatMap((raw: unknown) => {
    const entry = normalizeEntry(raw);
    if (!entry) return [];
    const source = raw as Record<string, unknown>;
    return [
      {
        ...entry,
        isFile: !entry.isDir,
        relativePath: String(source.relativePath ?? source.relative_path ?? entry.name),
        ...(Array.isArray(source.children) ? { children: normalizeDeliverableEntries(source.children) } : {}),
      },
    ];
  });
}

/** Accept both directory listings and the legacy wrapped tree response. */
export function collectDeliverables(entries: IDirOrFile[]): IDirOrFile[] {
  return entries
    .flatMap((entry) => (entry.isFile ? [entry] : collectDeliverables(entry.children ?? [])))
    .filter((file) => /\.(md|markdown|txt|pdf|docx|html|htm|png|jpg|svg|tsx|jsx|json)$/i.test(file.name))
    .toSorted((a, b) => a.relativePath.localeCompare(b.relativePath));
}

const ProductDeliverables: React.FC<{ workspace: string; onChooseWorkspace: () => void }> = ({
  workspace,
  onChooseWorkspace,
}) => {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<DeliverableFilter>('all');
  const [browse, setBrowse] = useState({ workspace, path: workspace });
  const directory = browse.workspace === workspace ? browse.path : workspace;
  const [opening, setOpening] = useState(false);
  const { openPreview, closePreview, isOpen } = usePreviewContext();
  const { data, error, isLoading, mutate } = useSWR(
    workspace ? ['product-deliverables', workspace, directory] : null,
    async () => {
      const entries = normalizeDeliverableEntries(
        await ipcBridge.fs.getFilesByDir.invoke({ dir: directory, root: workspace })
      );
      return entries.length === 1 && entries[0].fullPath === directory && entries[0].children
        ? entries[0].children
        : entries;
    },
    { revalidateOnFocus: true }
  );
  const folders = (data ?? []).filter((entry) => entry.isDir);
  const files = collectDeliverables(data ?? []).filter(
    (file) =>
      filter === 'all' ||
      (filter === 'documents'
        ? /\.(md|markdown|txt|pdf|docx)$/i.test(file.name)
        : /\.(html|htm|png|jpg|svg|tsx|jsx)$/i.test(file.name))
  );
  const openFile = async (file: IDirOrFile) => {
    setOpening(true);
    try {
      const fileRef = localFileRef(file.fullPath);
      const { contentType, language } = getFileTypeInfo(file.name);
      const payload = await resolvePreviewPayload(fileRef, contentType);
      openPreview(payload.content, contentType, {
        ...payload,
        fileRef,
        title: file.name,
        file_name: file.name,
        workspace,
        language,
        editable: false,
      });
    } catch {
      Message.error(t('guid.workbench.previewError'));
    } finally {
      setOpening(false);
    }
  };
  return (
    <aside className={styles.deliverables} aria-label={t('guid.workbench.deliverables')}>
      <div className={styles.panelHeading}>
        <div>
          <span className={styles.panelEyebrow}>{t('guid.workbench.projectSpace')}</span>
          <h2>{t('guid.workbench.deliverables')}</h2>
        </div>
        <Button
          type='text'
          size='mini'
          disabled={!workspace || isLoading}
          icon={<Refresh size={16} />}
          aria-label={t('guid.workbench.refresh')}
          onClick={() => void mutate()}
        />
      </div>
      <p className={styles.panelIntro}>{t('guid.workbench.deliverablesHint')}</p>
      <div className={styles.tabs}>
        {(['all', 'documents', 'preview'] as const).map((key) => (
          <Button
            key={key}
            type='text'
            size='small'
            className={filter === key ? styles.activeTab : ''}
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
          >
            {t(`guid.workbench.filters.${key}`)}
          </Button>
        ))}
      </div>
      {directory !== workspace && (
        <Button
          type='text'
          size='small'
          onClick={() => setBrowse({ workspace, path: directory.replace(/[\\/][^\\/]+$/, '') || workspace })}
        >
          {t('guid.workbench.parentFolder')}
        </Button>
      )}
      <Spin loading={isLoading || opening} className={styles.filesArea}>
        {error ? (
          <div className={styles.empty}>
            <FileText size={30} />
            <h3>{t('guid.workbench.loadError')}</h3>
            <Button onClick={() => void mutate()}>{t('guid.workbench.retry')}</Button>
          </div>
        ) : files.length > 0 || folders.length > 0 ? (
          <div className={styles.fileList}>
            {folders.map((folder) => (
              <Button
                key={folder.fullPath}
                type='text'
                className={styles.file}
                onClick={() => setBrowse({ workspace, path: folder.fullPath })}
              >
                <FolderOpen size={17} />
                <span>
                  <strong>{folder.name}</strong>
                </span>
                <ArrowRight size={13} />
              </Button>
            ))}
            {files.map((file) => (
              <Button key={file.fullPath} type='text' className={styles.file} onClick={() => void openFile(file)}>
                <FileText size={17} />
                <span>
                  <strong>{file.name}</strong>
                  {file.relativePath !== file.name && <small>{file.relativePath}</small>}
                </span>
                <ArrowRight size={13} />
              </Button>
            ))}
          </div>
        ) : (
          <div className={styles.empty}>
            <div className={styles.emptyArtwork}>
              <FileText size={32} />
              <FileCode size={24} />
            </div>
            <h3>{t(workspace ? 'guid.workbench.emptyFiles' : 'guid.workbench.emptyProject')}</h3>
            <p>{t(workspace ? 'guid.workbench.emptyFilesHint' : 'guid.workbench.emptyProjectHint')}</p>
            {!workspace && (
              <Button type='secondary' icon={<FolderOpen size={15} />} onClick={onChooseWorkspace}>
                {t('guid.workbench.chooseProject')}
              </Button>
            )}
          </div>
        )}
      </Spin>
      <div className={styles.panelFooter}>
        <span className={styles.statusDot} />
        <span>{t('guid.workbench.filesNote')}</span>
      </div>
      <Modal
        visible={isOpen}
        onCancel={closePreview}
        footer={null}
        title={t('guid.workbench.deliverables')}
        style={{ width: 'min(1000px, 94vw)' }}
        unmountOnExit
      >
        <div className={styles.previewBody}>
          <PreviewPanel />
        </div>
      </Modal>
    </aside>
  );
};
export default ProductDeliverables;
