/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Tooltip } from '@arco-design/web-react';
import { ListCheckbox, Plus } from '@icon-park/react';
import classNames from 'classnames';
import type { SiderTooltipProps } from '@renderer/utils/ui/siderTooltip';
import styles from '../Sider.module.css';

type SiderToolbarProps = {
  isMobile: boolean;
  isBatchMode: boolean;
  collapsed: boolean;
  siderTooltipProps: SiderTooltipProps;
  onNewChat: () => void;
  onToggleBatchMode: () => void;
};
const SiderToolbar: React.FC<SiderToolbarProps> = ({
  isMobile,
  isBatchMode,
  collapsed,
  siderTooltipProps,
  onNewChat,
  onToggleBatchMode,
}) => {
  const { t } = useTranslation();
  return (
    <div className={classNames('shrink-0 flex items-center gap-8px', collapsed && 'w-full justify-center')}>
      <Tooltip {...siderTooltipProps} content={t('conversation.welcome.newConversation')} position='right'>
        <Button
          type='text'
          onClick={onNewChat}
          aria-label={t('conversation.welcome.newConversation')}
          className={classNames(
            styles.newChatTrigger,
            '!h-34px flex-1 !flex items-center !justify-start gap-8px !px-10px !rounded-8px !bg-transparent !text-t-primary hover:!bg-fill-3',
            collapsed && '!justify-center !px-0',
            isMobile && 'sider-action-btn-mobile'
          )}
          icon={
            <span className='size-22px rd-6px bg-aou-2 border border-solid border-[var(--color-border-2)] flex items-center justify-center'>
              <Plus size={14} className={styles.newChatIcon} />
            </span>
          }
        >
          {!collapsed && <span className='text-14px font-medium'>{t('conversation.welcome.newConversation')}</span>}
        </Button>
      </Tooltip>
      {!collapsed && (
        <Tooltip
          {...siderTooltipProps}
          content={isBatchMode ? t('conversation.history.batchModeExit') : t('conversation.history.batchManage')}
          position='right'
        >
          <Button
            type='text'
            onClick={onToggleBatchMode}
            icon={<ListCheckbox size={14} />}
            aria-label={isBatchMode ? t('conversation.history.batchModeExit') : t('conversation.history.batchManage')}
            className={classNames(
              '!size-26px !p-0 !rounded-6px !text-t-secondary',
              isBatchMode && '!bg-aou-2',
              isMobile && 'sider-action-icon-btn-mobile'
            )}
          />
        </Tooltip>
      )}
    </div>
  );
};
export default SiderToolbar;
