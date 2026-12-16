import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key,
  }),
}));

import TeamViewToggle from '@/renderer/pages/team/components/TeamViewToggle';

describe('TeamViewToggle', () => {
  it('renders the three view modes with the active one highlighted', () => {
    render(<TeamViewToggle value='single' onChange={() => undefined} />);

    expect(screen.getByTestId('team-view-toggle-parallel')).toHaveAttribute('data-selected', 'false');
    expect(screen.getByTestId('team-view-toggle-single')).toHaveAttribute('data-selected', 'true');
    expect(screen.getByTestId('team-view-toggle-board')).toHaveAttribute('data-selected', 'false');
    expect(screen.queryByTestId('team-view-toggle-notice')).not.toBeInTheDocument();
  });

  it('shows the narrow-window notice next to the toggle', () => {
    render(<TeamViewToggle value='single' onChange={() => undefined} notice='窗口较窄，已切到单聊' />);

    expect(screen.getByTestId('team-view-toggle-notice')).toHaveTextContent('窗口较窄，已切到单聊');
  });

  it('offers the group-chat mode and reports the switch', () => {
    const onChange = vi.fn();
    render(<TeamViewToggle value='board' onChange={onChange} />);

    const chat = screen.getByTestId('team-view-toggle-chat');
    expect(chat).toHaveAttribute('data-selected', 'false');

    fireEvent.click(chat);
    expect(onChange).toHaveBeenCalledWith('chat');
  });
});
