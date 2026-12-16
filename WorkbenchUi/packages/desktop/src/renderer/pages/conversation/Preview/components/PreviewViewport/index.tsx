import { Button } from '@arco-design/web-react';
import { Computer, Iphone } from '@icon-park/react';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import styles from './PreviewViewport.module.css';

/** Resize the actual HTML viewport; this is a responsive preview, not device emulation. */
const PreviewViewport: React.FC<{ enabled: boolean; children: React.ReactNode }> = ({ enabled, children }) => {
  const { t } = useTranslation();
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  if (!enabled) return <>{children}</>;
  return (
    <div className={`${styles.viewport} ${enabled ? styles.enabled : ''}`}>
      {enabled && (
        <div className={styles.toolbar}>
          <span>{t('preview.viewport.title')}</span>
          <div className={styles.devices} role='group' aria-label={t('preview.viewport.title')}>
            <Button
              type='text'
              size='small'
              aria-pressed={device === 'desktop'}
              icon={<Computer size={15} />}
              onClick={() => setDevice('desktop')}
            >
              {t('preview.viewport.desktop')}
            </Button>
            <Button
              type='text'
              size='small'
              aria-pressed={device === 'mobile'}
              icon={<Iphone size={15} />}
              onClick={() => setDevice('mobile')}
            >
              {t('preview.viewport.mobile')}
            </Button>
          </div>
        </div>
      )}
      <div
        className={`${styles.frame} ${enabled && device === 'mobile' ? styles.mobile : ''}`}
        data-preview-device={enabled ? device : undefined}
      >
        {children}
      </div>
    </div>
  );
};
export default PreviewViewport;
