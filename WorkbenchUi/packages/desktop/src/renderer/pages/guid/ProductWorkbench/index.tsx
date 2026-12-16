import { Button, Message } from '@arco-design/web-react';
import { ArrowRight, FolderOpen, Light, Notes, Code } from '@icon-park/react';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { ipcBridge } from '@/common';
import { addRecentWorkspace } from '@/renderer/components/workspace';
import ProductDeliverables from './ProductDeliverables';
import styles from './ProductWorkbench.module.css';

type ProductWorkbenchProps = {
  children: React.ReactNode;
  workspace: string;
  onWorkspaceChange: (path: string) => void;
  onStart: (prompt: string, assistant: 'product-analyst' | 'product-manager' | 'product-developer') => void;
  needsModel: boolean;
  onConfigure: () => void;
};

/** Product-focused shell around the existing assistant and send controls. */
const ProductWorkbench: React.FC<ProductWorkbenchProps> = ({
  children,
  workspace,
  onWorkspaceChange,
  onStart,
  needsModel,
  onConfigure,
}) => {
  const { t } = useTranslation();
  const chooseWorkspace = async () => {
    try {
      const paths = await ipcBridge.dialog.showOpen.invoke({ properties: ['openDirectory', 'createDirectory'] });
      if (paths?.[0]) {
        addRecentWorkspace(paths[0]);
        onWorkspaceChange(paths[0]);
      }
    } catch {
      Message.error(t('guid.workbench.projectError'));
    }
  };
  const starters = ['idea', 'research', 'build'] as const;
  const starterIcons = [Light, Notes, Code];
  return (
    <div className={`${styles.workbench} ${workspace ? styles.withProject : ''}`}>
      <main className={styles.main}>
        <header className={styles.topbar}>
          <span className={styles.breadcrumb}>{t('guid.workbench.home')}</span>
          <Button type='text' size='small' icon={<FolderOpen size={16} />} onClick={() => void chooseWorkspace()}>
            {workspace ? workspace.split(/[\\/]/).pop() : t('guid.workbench.chooseProject')}
          </Button>
        </header>
        <div className={styles.canvas}>
          <div className={styles.hero}>
            <h1>{t('guid.workbench.title')}</h1>
            <p>{t('guid.workbench.subtitle')}</p>
          </div>
          <section className={styles.composer} aria-label={t('guid.workbench.composer')}>
            {children}
          </section>
          {needsModel && (
            <div className={styles.modelNotice}>
              <span>{t('guid.workbench.modelNotice')}</span>
              <Button type='text' size='small' onClick={onConfigure}>
                {t('guid.workbench.configure')}
                <ArrowRight size={13} />
              </Button>
            </div>
          )}
          <div className={styles.starterHeading}>{t('guid.workbench.startHeading')}</div>
          <div className={styles.starters}>
            {starters.map((key, i) => {
              const Icon = starterIcons[i];
              return (
                <Button
                  key={key}
                  type='text'
                  className={styles.starter}
                  onClick={() =>
                    onStart(
                      t(`guid.workbench.starters.${key}.prompt`),
                      key === 'build' ? 'product-developer' : key === 'research' ? 'product-analyst' : 'product-manager'
                    )
                  }
                >
                  <Icon size={16} />
                  <span>{t(`guid.workbench.starters.${key}.title`)}</span>
                  <ArrowRight size={14} />
                </Button>
              );
            })}
          </div>
        </div>
      </main>
      {workspace && <ProductDeliverables workspace={workspace} onChooseWorkspace={() => void chooseWorkspace()} />}
    </div>
  );
};
export default ProductWorkbench;
