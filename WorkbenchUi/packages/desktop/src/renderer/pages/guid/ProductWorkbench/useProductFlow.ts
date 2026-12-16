/**
 * Shared product-flow state read hook.
 *
 * Both surfaces that need "where is this project" (the conversation bar and the
 * home-page role buttons) read the same two endpoints and must share SWR cache
 * entries with the panels that write them — otherwise closing out research in
 * the panel would leave a stale bar behind. Hence the exported key builders.
 */
import { ipcBridge } from '@/common';
import type { ProductRecord, ProductResearch, ResearchReference } from '@/common/types/project';
import { useMemo } from 'react';
import useSWR from 'swr';
import {
  resolveProductFlow,
  resolveRoleStates,
  type ProductFlowState,
  type ProductRole,
  type ProductRoleState,
} from './productFlowState';

export const PRODUCT_RECORD_KEY = 'product-record';
export const PRODUCT_RESEARCH_KEY = 'product-research';

const EMPTY_REFS: ResearchReference[] = [];
const EMPTY_RESEARCH: ProductResearch = { references: EMPTY_REFS };

export type ProductFlowData = {
  record?: ProductRecord;
  refs: ResearchReference[];
  flow: ProductFlowState;
  roleStates: Record<ProductRole, ProductRoleState>;
  loading: boolean;
};

export function useProductFlow(workspace?: string): ProductFlowData {
  const { data: record, isLoading: recordLoading } = useSWR(
    workspace ? [PRODUCT_RECORD_KEY, workspace] : null,
    // A plain chat workspace has no `.product-manager` state — that is a normal
    // answer ("no product flow here"), not an error worth rendering.
    () => ipcBridge.product.status.invoke({ workspace: workspace! }).catch((): undefined => undefined)
  );
  const { data: research, isLoading: researchLoading } = useSWR(
    workspace ? [PRODUCT_RESEARCH_KEY, workspace] : null,
    () =>
      ipcBridge.product.researchStatus
        .invoke({ workspace: workspace! })
        .catch((): ProductResearch => EMPTY_RESEARCH)
  );

  const refs = research?.references ?? EMPTY_REFS;
  const flow = useMemo(() => resolveProductFlow(record, refs), [record, refs]);
  const roleStates = useMemo(() => resolveRoleStates(record, refs), [record, refs]);

  return { record, refs, flow, roleStates, loading: recordLoading || researchLoading };
}
