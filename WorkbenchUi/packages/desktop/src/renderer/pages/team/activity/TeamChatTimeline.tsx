/**
 * 群聊视图：全队消息合成一条按时间排序的时间线。
 *
 * 看板是「一人一列」，想读另一个成员的发言必须切到他的会话。这个视图不改数据，
 * 只是把 mailbox / task-board 里已经聚合好的条目按时间排成一列，让每个成员像
 * 群聊成员一样依次发言。
 *
 * 注意：这里显示的是 agent 之间**实际发送**的消息（任务指派、汇报、结论），
 * 不是它在自己会话里的完整思考与工具调用——那些仍在成员自己的会话里。
 */
import { Button, Input, Message, Spin, Tag } from '@arco-design/web-react';
import { Send } from '@icon-park/react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ipcBridge } from '@/common';
import type { TTeam } from '@/common/types/team/teamTypes';
import { useTeamTabs } from '../hooks/TeamTabsContext';
import { useTeamActivityFeed } from './useTeamActivityFeed';
import {
  ACTIVITY_USER_IDENTITY,
  buildActivityItems,
  isSystemMessageType,
  type ActivityItem,
} from './activityTypes';
import { formatActivityTime } from './activityTime';
import { clampStyle, useIsClamped } from './useIsClamped';

const AVATAR_SIZE = 28;

const initialsOf = (name: string): string => {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  // 中文取首字，拉丁文取首字母。
  return trimmed[0].toUpperCase();
};

const MessageLine: React.FC<{ item: Extract<ActivityItem, { kind: 'message' }>; nameOf: (id?: string) => string; colorOf: (id?: string) => string }> = ({
  item,
  nameOf,
  colorOf,
}) => {
  const { t } = useTranslation();
  const { message } = item;
  const [expanded, setExpanded] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const from = message.from_agent_id;
  // Messages you send from this very input land in the mailbox as `user`;
  // resolving them through the slot map would print the raw id.
  const isMine = from === ACTIVITY_USER_IDENTITY;
  const name = isMine ? t('team.chat.you', { defaultValue: '你' }) : nameOf(from);
  const color = isMine ? 'var(--color-primary)' : colorOf(from);
  const body = message.content || message.summary || '';
  const isClamped = useIsClamped(bodyRef, [body, expanded]);
  const time = formatActivityTime(message.created_at);

  return (
    <div className='flex gap-10px' data-testid='team-chat-line' data-message-id={message.id}>
      <span
        aria-hidden='true'
        className='shrink-0 inline-flex items-center justify-center rounded-full text-12px font-600 text-white select-none'
        style={{ width: AVATAR_SIZE, height: AVATAR_SIZE, backgroundColor: color }}
      >
        {initialsOf(name)}
      </span>
      <div className='min-w-0 flex-1 flex flex-col gap-4px'>
        <div className='flex items-baseline gap-8px text-12px'>
          <span className='font-600 text-[color:var(--color-text-1)]'>{name}</span>
          <span className='text-[color:var(--color-text-3)]' title={time.full}>
            {time.label}
          </span>
        </div>
        <div
          ref={bodyRef}
          className='text-13px leading-22px text-[color:var(--color-text-1)] whitespace-pre-wrap break-words'
          style={expanded ? undefined : clampStyle(10)}
        >
          {body}
        </div>
        <div className='flex items-center gap-10px text-11px text-[color:var(--color-text-3)]'>
          {(isClamped || expanded) && (
            <span
              role='button'
              tabIndex={0}
              className='cursor-pointer text-[color:var(--brand)]'
              onClick={() => setExpanded((v) => !v)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setExpanded((v) => !v)}
            >
              {expanded
                ? t('team.activity.collapse', { defaultValue: 'Collapse' })
                : t('team.activity.expand', { defaultValue: 'Expand' })}
            </span>
          )}
          {message.files?.length ? (
            <span>{t('team.activity.attachments', { count: message.files.length })}</span>
          ) : null}
        </div>
      </div>
    </div>
  );
};

const TaskLine: React.FC<{ item: Extract<ActivityItem, { kind: 'task' }>; nameOf: (id?: string) => string }> = ({
  item,
  nameOf,
}) => {
  const { task } = item;
  const time = formatActivityTime(task.created_at);
  const statusColor =
    task.status === 'completed' ? 'green' : task.status === 'in_progress' ? 'arcoblue' : task.status === 'deleted' ? 'red' : 'gray';
  const owner = task.owner ? nameOf(task.owner) : '';
  return (
    <div
      className='flex items-start gap-10px rounded-8px border border-dashed border-[color:var(--border-base)] bg-[color:var(--color-fill-1)] px-10px py-8px'
      data-testid='team-chat-task'
      data-task-id={task.id}
    >
      <Tag size='small' color={statusColor}>
        {task.status}
      </Tag>
      <div className='min-w-0 flex-1'>
        <div className='text-13px text-[color:var(--color-text-1)] break-words'>{task.subject}</div>
        <div className='mt-2px flex items-center gap-8px text-11px text-[color:var(--color-text-3)]'>
          {owner && <span>{owner}</span>}
          <span title={time.full}>{time.label}</span>
        </div>
      </div>
    </div>
  );
};

const TeamChatTimeline: React.FC<{ team: TTeam }> = ({ team }) => {
  const { t } = useTranslation();
  const { assistants, colorOf } = useTeamTabs();
  const knownSlots = useMemo(() => new Set(assistants.map((a) => a.slot_id)), [assistants]);
  const nameBySlot = useMemo(() => new Map(assistants.map((a) => [a.slot_id, a.assistant_name] as const)), [assistants]);
  const nameOf = (slotId?: string) => (slotId ? (nameBySlot.get(slotId) ?? slotId) : '');

  const { messages, tasks, isLoading, isLoadingMore, hasMore, loadMore } = useTeamActivityFeed(
    team.id,
    true,
    'asc',
    'all'
  );

  const items = useMemo(
    () =>
      buildActivityItems(messages, tasks, knownSlots, 'asc').filter(
        (item) => item.kind !== 'message' || !isSystemMessageType(item.message.msg_type)
      ),
    [messages, tasks, knownSlots]
  );

  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  /**
   * 群聊发言走 `POST /teams/{id}/messages`：这就是 leader 会话 sendbox 用的
   * 同一个入口（见 TeamChatView 的 isLeader 分支），消息落进 mailbox 并唤醒
   * leader 分派，所以时间线不需要本地回显——WS 会把这条消息推回来。
   */
  const send = useCallback(async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await ipcBridge.team.sendMessage.invoke({ team_id: team.id, input: text, files: [] });
      setDraft('');
      stickToBottomRef.current = true;
    } catch {
      Message.error(t('team.chat.sendFailed', { defaultValue: '发送失败，请稍后重试。' }));
    } finally {
      setSending(false);
    }
  }, [draft, sending, team.id, t]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !stickToBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [items.length]);

  if (isLoading) {
    return (
      <div className='flex-1 h-full flex items-center justify-center'>
        <Spin />
      </div>
    );
  }

  return (
    <div className='flex-1 h-full min-w-0 flex flex-col'>
      <div
        ref={scrollRef}
        className='flex-1 overflow-y-auto'
        data-testid='team-chat-timeline'
        onScroll={(e) => {
          const el = e.currentTarget;
          stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        <div className='mx-auto w-full max-w-820px px-20px py-14px flex flex-col gap-16px'>
          {hasMore && (
            <div className='flex justify-center'>
              <Button size='mini' loading={isLoadingMore} onClick={loadMore}>
                {t('team.activity.loadMore', { defaultValue: 'Load earlier' })}
              </Button>
            </div>
          )}
          {items.length === 0 ? (
            <div className='py-40px text-center text-13px text-[color:var(--color-text-3)]'>
              {t('team.chat.empty', { defaultValue: '还没有团队消息。派一个任务，成员发言会出现在这里。' })}
            </div>
          ) : (
            items.map((item) =>
              item.kind === 'message' ? (
                <MessageLine key={item.id} item={item} nameOf={nameOf} colorOf={colorOf} />
              ) : (
                <TaskLine key={item.id} item={item} nameOf={nameOf} />
              )
            )
          )}
        </div>
      </div>
      <div className='shrink-0 border-t border-solid border-s-0 border-e-0 border-b-0 border-[color:var(--border-base)]'>
        <div className='mx-auto w-full max-w-820px px-20px py-10px flex items-end gap-8px'>
          <Input.TextArea
            value={draft}
            onChange={setDraft}
            autoSize={{ minRows: 1, maxRows: 5 }}
            placeholder={t('team.chat.placeholder', {
              defaultValue: '给团队发消息，Leader 会分派给成员…',
            })}
            data-testid='team-chat-input'
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.shiftKey) return;
              // 中文输入法确认候选词也会触发 Enter，不能当成发送。
              if ((event.nativeEvent as KeyboardEvent).isComposing) return;
              event.preventDefault();
              void send();
            }}
          />
          <Button
            type='primary'
            loading={sending}
            disabled={!draft.trim()}
            onClick={() => void send()}
            data-testid='team-chat-send'
            icon={<Send theme='outline' size='15' fill='currentColor' />}
          />
        </div>
      </div>
    </div>
  );
};

export default TeamChatTimeline;
