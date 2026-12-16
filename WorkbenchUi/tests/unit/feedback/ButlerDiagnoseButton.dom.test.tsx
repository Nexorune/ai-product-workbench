/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * ButlerDiagnoseButton — the "Ask the Butler" chip mounted next to
 * FeedbackButton on conversation error surfaces. Clicking it must hand a
 * diagnosis prompt containing the error text to the talk-to-butler flow
 * (the same flow behind the report modal's "Solve via chat").
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => {
      if (key === 'settings.talkToButler.prompt.diagnoseChatError') {
        return `diagnose:${String(options?.error)}`;
      }
      return key;
    },
    i18n: { language: 'en' },
  }),
}));

const talkToButlerMock = vi.fn(() => Promise.resolve());
vi.mock('@/renderer/hooks/assistant/useTalkToButler', () => ({
  useTalkToButler: () => talkToButlerMock,
}));

import ButlerDiagnoseButton from '@/renderer/components/base/ButlerDiagnoseButton';

describe('ButlerDiagnoseButton', () => {
  beforeEach(() => {
    talkToButlerMock.mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders the solveWithButler label', () => {
    render(<ButlerDiagnoseButton errorText='boom' />);
    expect(screen.getByText('settings.talkToButler.solveWithButler')).toBeInTheDocument();
  });

  it('hands the error text to talkToButler inside the diagnosis prompt, asking for the instant entry', async () => {
    const user = userEvent.setup();
    render(<ButlerDiagnoseButton errorText='  connection reset  ' />);
    await user.click(screen.getByText('settings.talkToButler.solveWithButler'));

    expect(talkToButlerMock).toHaveBeenCalledTimes(1);
    // `instant: true` is what lands the home page on 「即时任务」 instead of
    // pinning the Butler assistant.
    expect(talkToButlerMock).toHaveBeenCalledWith({ prompt: 'diagnose:connection reset', instant: true });
  });

  it('stops click propagation so the surrounding bubble does not react', async () => {
    const user = userEvent.setup();
    const outerClick = vi.fn();
    render(
      <div onClick={outerClick}>
        <ButlerDiagnoseButton errorText='boom' />
      </div>
    );
    await user.click(screen.getByText('settings.talkToButler.solveWithButler'));
    expect(outerClick).not.toHaveBeenCalled();
  });
});
