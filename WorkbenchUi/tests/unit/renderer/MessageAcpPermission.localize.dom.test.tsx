/**
 * ACP agents answer in their own language, so a Cursor permission card used to
 * read "Allow once / Read file" inside an otherwise Chinese UI. These tests pin
 * that the card is driven by the protocol-level `kind`, not by the agent's copy,
 * while the agent's wording survives as the subtitle.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import MessageAcpPermission from '@/renderer/pages/conversation/Messages/acp/MessageAcpPermission';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => {
      const labels: Record<string, string> = {
        'messages.permissionKind.execute': '执行命令',
        'messages.permissionKind.edit': '修改文件',
        'messages.permissionKind.read': '读取文件',
        'messages.permissionKind.fetch': '访问网络',
        'messages.permissionKind.tool': '调用工具',
        'messages.permissionOption.allowOnce': '允许一次',
        'messages.permissionOption.allowAlways': '始终允许',
        'messages.permissionOption.rejectOnce': '拒绝一次',
        'messages.permissionOption.rejectAlways': '始终拒绝',
        'messages.chooseAction': '选择操作',
        'messages.option': '选项',
        'messages.command': '命令',
        'messages.requestDetails': '请求内容',
      };
      return labels[key] ?? (options?.defaultValue as string) ?? key;
    },
  }),
}));

vi.mock('@/common/adapter/ipcBridge', () => ({
  conversation: { confirmMessage: { invoke: vi.fn() } },
}));

const makeMessage = (overrides: Record<string, unknown> = {}) =>
  ({
    id: 'msg-1',
    conversation_id: 'conv-1',
    type: 'acp_permission',
    content: {
      session_id: 'sess-1',
      options: [
        { option_id: 'allow', name: 'Allow once', kind: 'allow_once' },
        { option_id: 'deny', name: 'Reject', kind: 'reject_once' },
      ],
      tool_call: {
        tool_call_id: 'tool-1',
        title: 'Read file: /tmp/spec.md',
        kind: 'read',
      },
      ...overrides,
    },
  }) as never;

describe('MessageAcpPermission localisation', () => {
  it('renders the operation kind in Chinese instead of the raw enum', () => {
    render(<MessageAcpPermission message={makeMessage()} />);
    expect(screen.getByText('读取文件')).toBeTruthy();
    expect(screen.queryByText('read')).toBeNull();
  });

  it('labels the options from their protocol kind, not the agent wording', () => {
    render(<MessageAcpPermission message={makeMessage()} />);
    expect(screen.getByText('允许一次')).toBeTruthy();
    expect(screen.getByText('拒绝一次')).toBeTruthy();
    expect(screen.queryByText('Allow once')).toBeNull();
    expect(screen.queryByText('Reject')).toBeNull();
  });

  it('keeps the agent wording as the subtitle so the target is not lost', () => {
    render(<MessageAcpPermission message={makeMessage()} />);
    expect(screen.getByText('Read file: /tmp/spec.md')).toBeTruthy();
  });

  it('falls back to the agent label when the option has no known kind', () => {
    render(
      <MessageAcpPermission
        message={makeMessage({
          options: [{ option_id: 'x', name: 'Use MCP tool', kind: 'custom_kind' }],
        })}
      />
    );
    expect(screen.getByText('Use MCP tool')).toBeTruthy();
  });

  it('maps a command request to 执行命令', () => {
    render(
      <MessageAcpPermission
        message={makeMessage({
          options: [{ option_id: 'allow', name: 'Allow', kind: 'allow_always' }],
          tool_call: { tool_call_id: 'tool-2', title: 'npm test', kind: 'execute', raw_input: { command: 'npm test' } },
        })}
      />
    );
    expect(screen.getByText('执行命令')).toBeTruthy();
    expect(screen.getByText('始终允许')).toBeTruthy();
  });
});
