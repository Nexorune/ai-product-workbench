/**
 * 「即时任务」 is the only cell on the home strip that is not a product stage.
 *
 * It deliberately has no picker of its own: the agent switcher under the input
 * box already lists every runnable agent, so this entry only marks "not a
 * product stage" and hands the choice down there. These tests pin that it
 * renders as a fourth cell of the same row, that it never steals the product
 * selection, and that it reports the selected state back.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { ProductRoles } from '@/renderer/pages/guid/ProductWorkbench/ProductEntry';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
}));

const labels = (buttons: HTMLElement[]) => buttons.map((button) => button.textContent?.replace(/\s/g, ''));

describe('ProductRoles row', () => {
  it('renders the three stages plus the instant entry', () => {
    render(
      <ProductRoles
        selected='product-manager'
        available={['product-analyst', 'product-manager', 'product-developer']}
        onSelect={vi.fn()}
        onInstant={vi.fn()}
      />
    );
    expect(labels(screen.getAllByRole('button').slice(0, 4))).toEqual([
      'guid.product.research.role',
      'guid.product.planRole',
      'guid.product.buildRole',
      'guid.product.instantTask',
    ]);
  });

  it('omits the instant entry when the host does not offer it', () => {
    render(<ProductRoles selected={null} available={['product-analyst']} onSelect={vi.fn()} />);
    expect(screen.queryByText('guid.product.instantTask')).toBeNull();
  });

  it('calls onInstant instead of changing the selected stage', () => {
    const onInstant = vi.fn();
    const onSelect = vi.fn();
    render(
      <ProductRoles selected='product-manager' available={['product-manager']} onSelect={onSelect} onInstant={onInstant} />
    );
    fireEvent.click(screen.getByText('guid.product.instantTask'));
    expect(onInstant).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('marks the instant cell as pressed and clears the stages while it is active', () => {
    render(
      <ProductRoles
        selected='codex'
        available={['product-analyst', 'product-manager', 'product-developer']}
        onSelect={vi.fn()}
        onInstant={vi.fn()}
        instantActive
      />
    );
    const buttons = screen.getAllByRole('button');
    expect(buttons[3].getAttribute('aria-pressed')).toBe('true');
    expect(buttons.slice(0, 3).map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false']);
  });
});
