/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { Button, Dropdown, Menu } from '@arco-design/web-react';
import { Help } from '@icon-park/react';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import styles from '../index.module.css';

type QuickActionButtonsProps = {
  onOpenLink: (url: string) => void;
  onOpenBugReport: () => void;
  inactiveBorderColor: string;
  activeShadow: string;
};

const QuickActionButtons: React.FC<QuickActionButtonsProps> = ({ onOpenBugReport }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <div className={styles.guidQuickActions}>
      <Dropdown
        trigger='click'
        droplist={
          <Menu>
            <Menu.Item key='feedback' onClick={onOpenBugReport}>
              {t('conversation.welcome.quickActionFeedback')}
            </Menu.Item>
            <Menu.Item key='about' onClick={() => void navigate('/settings/about')}>
              {t('settings.about')}
            </Menu.Item>
            <Menu.Item key='webui' onClick={() => void navigate('/settings/webui')}>
              {t('settings.webui')}
            </Menu.Item>
          </Menu>
        }
      >
        <Button type='text' size='small' icon={<Help size={15} />}>
          {t('guid.product.help')}
        </Button>
      </Dropdown>
    </div>
  );
};
export default QuickActionButtons;
