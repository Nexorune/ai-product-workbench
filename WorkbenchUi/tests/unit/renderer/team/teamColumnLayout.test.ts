import { describe, expect, it } from 'vitest';
import {
  TEAM_COLUMN_MIN_PX,
  isParallelCrowded,
  resolveEffectiveViewMode,
} from '@/renderer/pages/team/utils/teamColumnLayout';

describe('isParallelCrowded', () => {
  it('fits when every column keeps the readable floor', () => {
    // 2 × 280 = 560 <= 600
    expect(isParallelCrowded({ memberCount: 2, availableWidth: 600 })).toBe(false);
    // 边界：正好等于预算也放得下
    expect(isParallelCrowded({ memberCount: 2, availableWidth: 560 })).toBe(false);
  });

  it('is crowded when one pixel short of the budget', () => {
    expect(isParallelCrowded({ memberCount: 2, availableWidth: 559 })).toBe(true);
  });

  it('reproduces the reported three-member case (1092px window)', () => {
    // 窗口 1092 − 左导航 240 − 文件面板 260 = 592 可用宽；3 列需要 840。
    expect(isParallelCrowded({ memberCount: 3, availableWidth: 592 })).toBe(true);
  });

  it('keeps a two-member team parallel at the same window width', () => {
    expect(isParallelCrowded({ memberCount: 2, availableWidth: 592 })).toBe(false);
  });

  it('never downgrades a single member team', () => {
    expect(isParallelCrowded({ memberCount: 1, availableWidth: 200 })).toBe(false);
    expect(isParallelCrowded({ memberCount: 0, availableWidth: 200 })).toBe(false);
  });

  it('treats an unmeasured width as "not crowded" to avoid a first-frame flash', () => {
    expect(isParallelCrowded({ memberCount: 3, availableWidth: 0 })).toBe(false);
    expect(isParallelCrowded({ memberCount: 3, availableWidth: Number.NaN })).toBe(false);
  });

  it('honours an overridden floor', () => {
    expect(isParallelCrowded({ memberCount: 3, availableWidth: 700, minColumnWidth: 200 })).toBe(false);
    expect(isParallelCrowded({ memberCount: 3, availableWidth: 700, minColumnWidth: 0 })).toBe(false);
  });

  it('exposes a floor wide enough for the column cards', () => {
    expect(TEAM_COLUMN_MIN_PX).toBeGreaterThanOrEqual(280);
  });
});

describe('resolveEffectiveViewMode', () => {
  it('downgrades parallel to single only when crowded', () => {
    expect(resolveEffectiveViewMode('parallel', true)).toBe('single');
    expect(resolveEffectiveViewMode('parallel', false)).toBe('parallel');
  });

  it('leaves the board view alone — it does not split into columns', () => {
    expect(resolveEffectiveViewMode('board', true)).toBe('board');
  });

  it('never upgrades a manual single choice back to parallel', () => {
    expect(resolveEffectiveViewMode('single', false)).toBe('single');
    expect(resolveEffectiveViewMode('single', true)).toBe('single');
  });
});
