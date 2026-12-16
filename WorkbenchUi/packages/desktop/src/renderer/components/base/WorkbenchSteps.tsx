/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Steps } from '@arco-design/web-react';
import type { StepsProps } from '@arco-design/web-react/es/Steps';
import classNames from 'classnames';
import React from 'react';

/**
 * 步骤条组件属性 / Steps component props
 */
export interface WorkbenchStepsProps extends StepsProps {
  /** 额外的类名 / Additional class name */
  className?: string;
}

/**
 * 步骤条组件 / Steps component
 *
 * 基于 Arco Design Steps 的封装，提供统一的样式主题
 * Wrapper around Arco Design Steps with unified theme styling
 *
 * @features
 * - 自定义品牌色主题 / Custom brand color theme
 * - 完成态的特殊样式处理 / Special styling for finished state
 * - 完整的 Arco Steps API 支持 / Full Arco Steps API support
 *
 * @example
 * ```tsx
 * // 基本用法 / Basic usage
 * <WorkbenchSteps current={1}>
 *   <WorkbenchSteps.Step title="步骤1" description="这是描述" />
 *   <WorkbenchSteps.Step title="步骤2" description="这是描述" />
 *   <WorkbenchSteps.Step title="步骤3" description="这是描述" />
 * </WorkbenchSteps>
 *
 * // 垂直步骤条 / Vertical steps
 * <WorkbenchSteps current={1} direction="vertical">
 *   <WorkbenchSteps.Step title="步骤1" description="描述" />
 *   <WorkbenchSteps.Step title="步骤2" description="描述" />
 * </WorkbenchSteps>
 *
 * // 带图标的步骤条 / Steps with icons
 * <WorkbenchSteps current={1}>
 *   <WorkbenchSteps.Step title="完成" icon={<IconCheck />} />
 *   <WorkbenchSteps.Step title="进行中" icon={<IconLoading />} />
 *   <WorkbenchSteps.Step title="待处理" icon={<IconClock />} />
 * </WorkbenchSteps>
 *
 * // 迷你版步骤条 / Mini steps
 * <WorkbenchSteps current={1} size="small" type="dot">
 *   <WorkbenchSteps.Step title="步骤1" />
 *   <WorkbenchSteps.Step title="步骤2" />
 *   <WorkbenchSteps.Step title="步骤3" />
 * </WorkbenchSteps>
 * ```
 *
 * @see arco-override.css for custom styles (.aionui-steps)
 */
const WorkbenchSteps: React.FC<WorkbenchStepsProps> & { Step: typeof Steps.Step } = ({ className, ...props }) => {
  return <Steps {...props} className={classNames('workbench-steps', className)} />;
};

WorkbenchSteps.displayName = 'WorkbenchSteps';

// 导出子组件 / Export sub-component
WorkbenchSteps.Step = Steps.Step;

export default WorkbenchSteps;
