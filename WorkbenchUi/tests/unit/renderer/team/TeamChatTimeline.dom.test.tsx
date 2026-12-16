/**
 * 群聊视图存在的理由：看板是「一人一列」，为了读一句话要切到对应成员。
 * 这些测试钉住两件事——全队消息按时间合成一条线，发言者区分得出来。
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import React from 'react';

const feed = vi.hoisted(() => ({
  messages: [] as Array<Record<string, unknown>>,
  tasks: [] as Array<Record<string, unknown>>,
}));

const sendInvoke = vi.hoisted(() => vi.fn());

vi.mock('@/common', () => ({
  ipcBridge: {
    team: {
      sendMessage: { invoke: sendInvoke },
    },
  },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key,
  }),
}));

vi.mock('@/renderer/pages/team/hooks/TeamTabsContext', () => ({
  useTeamTabs: () => ({
    assistants: [
      { slot_id: 'slot-a', assistant_name: 'Cursor', assistant_backend: 'cursor' },
      { slot_id: 'slot-b', assistant_name: 'Codex CLI', assistant_backend: 'codex' },
    ],
    colorOf: (slotId?: string) => (slotId === 'slot-b' ? 'rgb(2, 2, 2)' : 'rgb(1, 1, 1)'),
  }),
}));

vi.mock('@/renderer/pages/team/activity/useTeamActivityFeed', () => ({
  useTeamActivityFeed: () => ({
    messages: feed.messages,
    tasks: feed.tasks,
    isLoading: false,
    isLoadingMore: false,
    hasMore: false,
    loadMore: vi.fn(),
  }),
}));

import TeamChatTimeline from '@/renderer/pages/team/activity/TeamChatTimeline';

const message = (id: string, from: string, content: string, createdAt: number) => ({
  id,
  team_id: 'team-1',
  from_agent_id: from,
  to_agent_id: 'slot-a',
  msg_type: 'message',
  content,
  files: [],
  read: true,
  created_at: createdAt,
});

describe('TeamChatTimeline', () => {
  it('merges every member into one chronological line', () => {
    // Returned out of order on purpose: the feed is not required to be sorted.
    feed.messages = [
      message('m2', 'slot-b', '正方反驳：功能判定站不住', 2000),
      message('m1', 'slot-a', '反方立论：AI 伴侣不算陪伴', 1000),
    ];
    feed.tasks = [];

    render(<TeamChatTimeline team={{ id: 'team-1' } as never} />);

    const lines = screen.getAllByTestId('team-chat-line');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toHaveTextContent('反方立论');
    expect(lines[1]).toHaveTextContent('正方反驳');
  });

  it('labels each line with its own speaker', () => {
    feed.messages = [
      message('m1', 'slot-a', '反方立论', 1000),
      message('m2', 'slot-b', '正方反驳', 2000),
    ];
    feed.tasks = [];

    render(<TeamChatTimeline team={{ id: 'team-1' } as never} />);

    expect(screen.getByText('Cursor')).toBeTruthy();
    expect(screen.getByText('Codex CLI')).toBeTruthy();
  });

  it('drops idle/system notices so the timeline only carries speech', () => {
    feed.messages = [
      message('m1', 'slot-a', '反方立论', 1000),
      { ...message('m2', 'slot-b', 'idle', 2000), msg_type: 'idle_notification' },
    ];
    feed.tasks = [];

    render(<TeamChatTimeline team={{ id: 'team-1' } as never} />);

    expect(screen.getAllByTestId('team-chat-line')).toHaveLength(1);
  });

  it('shows assigned tasks on the same line as the talk', () => {
    feed.messages = [message('m1', 'slot-a', '反方立论', 1000)];
    feed.tasks = [
      {
        id: 'task-1',
        team_id: 'team-1',
        subject: '第2轮·反方互驳',
        status: 'in_progress',
        owner: 'slot-a',
        blocked_by: [],
        blocks: [],
        created_at: 1500,
      },
    ];

    render(<TeamChatTimeline team={{ id: 'team-1' } as never} />);

    expect(screen.getByText('第2轮·反方互驳')).toBeTruthy();
    expect(screen.getByTestId('team-chat-task')).toBeTruthy();
  });

  it('says so when there is nothing yet', () => {
    feed.messages = [];
    feed.tasks = [];

    render(<TeamChatTimeline team={{ id: 'team-1' } as never} />);

    expect(screen.getByText(/还没有团队消息/)).toBeTruthy();
  });

  it('sends what you type to the team, without switching to a member', async () => {
    feed.messages = [];
    feed.tasks = [];
    sendInvoke.mockReset();
    sendInvoke.mockResolvedValue({});

    render(<TeamChatTimeline team={{ id: 'team-1' } as never} />);

    const input = screen.getByTestId('team-chat-input');
    fireEvent.change(input, { target: { value: '继续，把反方第 3 轮补完' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() =>
      expect(sendInvoke).toHaveBeenCalledWith({
        team_id: 'team-1',
        input: '继续，把反方第 3 轮补完',
        files: [],
      })
    );
  });

  it('keeps Shift+Enter as a newline instead of sending', () => {
    feed.messages = [];
    feed.tasks = [];
    sendInvoke.mockReset();

    render(<TeamChatTimeline team={{ id: 'team-1' } as never} />);

    const input = screen.getByTestId('team-chat-input');
    fireEvent.change(input, { target: { value: '第一行' } });
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });

    expect(sendInvoke).not.toHaveBeenCalled();
  });
});
