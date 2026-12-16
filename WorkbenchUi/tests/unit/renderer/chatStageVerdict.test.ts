import { describe, expect, it } from 'vitest';
import { chatStageVerdict, isStageGateError } from '@/renderer/pages/conversation/ProductFlow/chatStageVerdict';

describe('chatStageVerdict', () => {
  it('treats a short agreement as approval', () => {
    expect(chatStageVerdict('通过')).toEqual({ action: 'approve' });
    expect(chatStageVerdict(' 就按这个 ')).toEqual({ action: 'approve' });
  });

  it('treats a reasoned rejection as a rejection', () => {
    expect(chatStageVerdict('退回：用户不是买家')).toEqual({ action: 'reject', reason: '用户不是买家' });
  });

  it('leaves ordinary replies alone', () => {
    expect(chatStageVerdict('通过，但是第一版也要给商家用')).toBeNull();
    expect(chatStageVerdict('退回')).toBeNull();
  });

  it('accepts the English equivalents without matching sentences', () => {
    expect(chatStageVerdict('Approve')).toEqual({ action: 'approve' });
    expect(chatStageVerdict('reject: users are not buyers')).toEqual({
      action: 'reject',
      reason: 'users are not buyers',
    });
    expect(chatStageVerdict('Approved, but the first version must serve merchants too')).toBeNull();
  });

  it('recognises the gate refusal so the sender can point at the acceptance bar', () => {
    expect(
      isStageGateError(
        'Open Project progress and complete the current document review or stage acceptance. The stage is awaiting your review'
      )
    ).toBe(true);
    expect(isStageGateError('network unreachable')).toBe(false);
  });
});
