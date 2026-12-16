/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * WorkbenchUi 基础组件库统一导出 / WorkbenchUi base components unified exports
 *
 * 提供所有基础组件和类型的统一导出入口
 * Provides unified export entry for all base components and types
 */

// ==================== 组件导出 / Component Exports ====================

export { default as WorkbenchModal } from './WorkbenchModal';
export { default as WorkbenchCollapse } from './WorkbenchCollapse';
export { default as WorkbenchSelect } from './WorkbenchSelect';
export { default as WorkbenchScrollArea } from './WorkbenchScrollArea';
export { default as WorkbenchSteps } from './WorkbenchSteps';
export { default as WorkbenchSearchInput } from './WorkbenchSearchInput';
export { default as WorkbenchInlineSearchInput } from './WorkbenchInlineSearchInput';

// ==================== 类型导出 / Type Exports ====================

// WorkbenchModal 类型 / WorkbenchModal types
export type {
  ModalSize,
  ModalHeaderConfig,
  ModalFooterConfig,
  ModalContentStyleConfig,
  WorkbenchModalProps,
} from './WorkbenchModal';
export { MODAL_SIZES } from './WorkbenchModal';

// WorkbenchCollapse 类型 / WorkbenchCollapse types
export type { WorkbenchCollapseProps, WorkbenchCollapseItemProps } from './WorkbenchCollapse';

// WorkbenchSelect 类型 / WorkbenchSelect types
export type { WorkbenchSelectProps } from './WorkbenchSelect';

// WorkbenchSteps 类型 / WorkbenchSteps types
export type { WorkbenchStepsProps } from './WorkbenchSteps';

// WorkbenchSearchInput 类型 / WorkbenchSearchInput types
export type { WorkbenchSearchInputProps } from './WorkbenchSearchInput';

// WorkbenchInlineSearchInput 类型 / WorkbenchInlineSearchInput types
export type { WorkbenchInlineSearchInputProps } from './WorkbenchInlineSearchInput';
