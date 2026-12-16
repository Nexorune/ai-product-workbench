/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Project Explorer HTTP control-plane DTOs (stage3 contract
 * `explorer-stage3-be-http-contract.md`). The control plane (project metadata:
 * roots / display_path / runtime_status) is HTTP; the data plane (directory
 * contents) is the WS `fs/*` monitor. These shapes mirror the backend
 * `workbench-api-types/project` DTOs 1:1 — no absolute path / canonical / folder_id
 * is ever sent to the front-end (it only ever deals in `{ pe_id, relative_path }`).
 */

/** Whether a root's underlying folder is currently reachable (root-row status). */
export type ProjectRuntimeStatus = 'available' | 'missing' | 'permission_denied' | 'disconnected';

/** A pe entry's role in the project: the immutable workspace vs an attached folder. */
export type ProjectEntryRole = 'workspace' | 'attached';

/**
 * One project_explorer entry (a pe root). Same shape whether returned inside
 * `GET /api/projects/{id}` or from `POST .../folders` (attach). Backend sorts
 * `entries` by `order_index` ascending — the front-end does not re-sort.
 */
export type ProjectEntryDto = {
  pe_id: string;
  role: ProjectEntryRole;
  /** User label; when null the front-end falls back to the display_path basename. */
  display_name?: string | null;
  /** Human-facing read-only path (derived from the folder's resource_uri). */
  display_path: string;
  order_index: number;
  runtime_status: ProjectRuntimeStatus;
};

/** `GET /api/projects/{id}` response. */
export type ProjectDetailDto = {
  project_id: string;
  name: string;
  explorer: {
    /** pe_id of the workspace root (pinned + non-removable in the tree). */
    workspace_pe_id: string;
    entries: ProjectEntryDto[];
  };
};

/** `POST /api/projects/{id}/folders` request body. `uri` is a `file://…` URI. */
export type AttachFolderRequest = {
  uri: string;
  display_name?: string;
};

/**
 * Stable domain error codes on the attach path (surfaced via BackendHttpError.code).
 * Subdir attach is idempotent focus (200, existing entry — not an error); the
 * codes below are the 4xx cases the UI branches on.
 */
export const PROJECT_ERROR_DUPLICATE = 'project_explorer_duplicate';
export const PROJECT_ERROR_OVERLAP = 'project_explorer_overlap';

/** Same durable record used by the product-lifecycle skill in each workspace. */
export type ProductDocument = { path: string; sha256: string; content: string };
export type ProductEvidence = {
  version: number;
  kind: 'test' | 'preview' | 'model';
  status: 'passed' | 'failed' | 'pending';
  detail: string;
  at: string;
  stage?: ProductWorkflowStage;
  attempt?: number;
};

export const PRODUCT_WORKFLOW_STAGES = [
  'requirements',
  'technical',
  'backend',
  'frontend',
  'deployment',
  'closeout',
] as const;
export type ProductWorkflowStage = (typeof PRODUCT_WORKFLOW_STAGES)[number];
export const PRODUCT_WORKFLOW_CHECKS = [
  'scope',
  'tests',
  'model',
  'quality',
  'secrets',
  'persistence',
  'responsive',
  'readme',
  'state',
  'evidence',
] as const;
export type ProductWorkflowCheck = {
  id: (typeof PRODUCT_WORKFLOW_CHECKS)[number];
  result: 'yes' | 'no' | 'na';
  reason?: string;
};
export type ProductWorkflowStageRecord = {
  status: 'pending' | 'working' | 'review' | 'approved';
  attempt: number;
  documents: Record<string, ProductDocument>;
  bundle?: {
    screenshot?: { path: string; sha256: string };
    instructions?: ProductDocument;
    checklist: ProductWorkflowCheck[];
  };
  submitted_at?: string;
  approved_at?: string;
  approved_by?: string;
  feedback?: string;
};
export type ProductWorkflow = {
  schema: 1;
  version: number;
  revision: number;
  current_stage: ProductWorkflowStage | 'completed';
  stages: Record<ProductWorkflowStage, ProductWorkflowStageRecord>;
};
export type ProductWorkflowRequest = {
  workspace: string;
  version: number;
  revision?: number;
  action: 'enable' | 'start' | 'approve' | 'reject' | 'reopen';
  stage?: ProductWorkflowStage;
  reason?: string;
};
export type ProductRecord = {
  initialized?: boolean;
  title?: string;
  idea?: string;
  version?: number;
  confirmed_version?: number | null;
  spec_current?: boolean;
  spec?: {
    prd: ProductDocument;
    acceptance: ProductDocument;
    technical?: ProductDocument;
    plan?: ProductDocument;
  } | null;
  decisions?: Record<string, { value: string; source: string }>;
  evidence?: ProductEvidence[];
  phase?: { version: number; value: 'developing'; at: string };
  workflow?: ProductWorkflow;
  workflow_current?: boolean;
  workflow_issues?: string[];
};

/** Evidence-backed reference research, stored independently of confirmed product specs. */
export type ResearchFinding = {
  id: string;
  title: string;
  detail: string;
  confidence: 'observed' | 'inferred' | 'unknown';
  evidence: string[];
  selection: 'none' | 'candidate' | 'adopted' | 'deferred' | 'rejected';
};
export type ResearchReference = {
  id: string;
  kind: 'source' | 'website' | 'app' | 'report';
  name: string;
  target: string;
  question: string;
  status: 'pending' | 'analyzing' | 'partial' | 'completed' | 'failed';
  summary: string;
  report_path?: string;
  findings: ResearchFinding[];
  created_at?: string;
  updated_at?: string;
};
export type ProductResearch = { references: ResearchReference[] };
