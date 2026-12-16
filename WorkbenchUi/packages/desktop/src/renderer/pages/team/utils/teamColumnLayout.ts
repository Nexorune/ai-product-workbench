/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { TeamViewMode } from '../hooks/useTeamViewMode';

/**
 * 并行视图单列的可读下限（px）。
 *
 * 低于这个宽度，列内的建议卡、模型胶囊、发送框提示会被挤成省略号，读者也无法
 * 同时对照两列回答——继续硬塞只会得到「半列被裁 + 后面的成员看不见」。所以
 * 并行视图在进入前先做一次宽度预算，不够就降级为单聊。
 *
 * 取 280 而不是 400：旧的 400 硬底让三人团队在 1092px 窗口里必然横向溢出
 * （需要 1200px，实际只有 ~592px），而 280 能让两人团队在同样窗口下仍然并排。
 */
export const TEAM_COLUMN_MIN_PX = 280;

type ParallelBudgetInput = {
  /** 参与并排的成员数（Leader 也算一列）。 */
  memberCount: number;
  /** 列区可用宽度（px）。测量未完成时传 0，表示「还判断不了」。 */
  availableWidth: number;
  /** 单列可读下限，默认 TEAM_COLUMN_MIN_PX；测试可覆盖。 */
  minColumnWidth?: number;
};

/**
 * 并行视图是否放不下。
 *
 * 判定规则：`availableWidth < memberCount × minColumnWidth`。
 * - `availableWidth <= 0` 视为测量未完成 → 不降级（保持用户偏好，避免首帧闪烁）；
 * - `memberCount <= 1` 恒为 false（单成员没有并排可比）。
 */
export function isParallelCrowded({
  memberCount,
  availableWidth,
  minColumnWidth = TEAM_COLUMN_MIN_PX,
}: ParallelBudgetInput): boolean {
  if (memberCount <= 1) return false;
  if (!Number.isFinite(availableWidth) || availableWidth <= 0) return false;
  if (!Number.isFinite(minColumnWidth) || minColumnWidth <= 0) return false;
  return availableWidth < memberCount * minColumnWidth;
}

/**
 * 实际渲染用的视图模式。
 *
 * 只把「并行」降级成「单聊」；看板视图不参与宽度预算（它是整块看板，不分列）。
 * 用户记住的偏好不被覆盖，窗口拉宽后会自动回到并行。
 */
export function resolveEffectiveViewMode(
  viewMode: TeamViewMode,
  crowded: boolean
): TeamViewMode {
  return viewMode === 'parallel' && crowded ? 'single' : viewMode;
}
