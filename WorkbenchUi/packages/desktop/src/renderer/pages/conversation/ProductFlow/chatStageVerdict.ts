import { ipcBridge } from '@/common';
import type { ProductWorkflowStage } from '@/common/types/project';
import { productRoleId, type ProductRoleId } from '@renderer/pages/guid/ProductWorkbench/roleBinding';

/**
 * Stages a role is allowed to decide from its own chat.
 *
 * The verdict arrives as plain user text, so it carries no proof of which
 * stage it refers to. Narrowing it to the stage the role owns is what keeps a
 * "通过" typed in the wrong chat from approving someone else's document.
 * Research has no approval gate, hence the empty list.
 */
const OWNED: Record<ProductRoleId, readonly ProductWorkflowStage[]> = {
  'product-analyst': [],
  'product-manager': ['requirements', 'technical'],
  'product-developer': ['backend', 'frontend', 'deployment', 'closeout'],
};

/** Which role each stage belongs to. Every stage has exactly one owner. */
const STAGE_OWNER = new Map<ProductWorkflowStage, ProductRoleId>(
  (Object.entries(OWNED) as Array<[ProductRoleId, readonly ProductWorkflowStage[]]>).flatMap(([role, stages]) =>
    stages.map((stage) => [stage, role] as [ProductWorkflowStage, ProductRoleId])
  )
);

export type ChatStageVerdict = { action: 'approve' } | { action: 'reject'; reason: string };

/**
 * A short reply that is a decision. Anything longer is ordinary conversation:
 * "通过，但是第一版也要给商家用" is feedback the agent has to read, not a
 * rubber stamp.
 */
export function chatStageVerdict(text: string): ChatStageVerdict | null {
  const value = text.trim();
  if (/^(通过|同意|就按这个|approve|approved)$/i.test(value)) return { action: 'approve' };
  const rejected = value.match(/^(?:退回|reject)(?:[：:]\s*|\s+)(\S[\s\S]*)$/i);
  if (rejected?.[1]?.trim()) return { action: 'reject', reason: rejected[1].trim() };
  return null;
}

export type StageVerdictOutcome =
  | { status: 'applied'; stage: ProductWorkflowStage; action: ChatStageVerdict['action'] }
  /** A decision was typed, but no stage this role owns is waiting for one. */
  | { status: 'not-review' };

export type StageVerdictContext = {
  /**
   * Skills attached to the conversation.
   *
   * The assistant id is the primary role source, but it is resolved through
   * several legacy fallbacks; when it comes back empty the chat would silently
   * stop approving, which is the exact failure this whole path exists to fix.
   * The skills array comes straight from the conversation record, so it is the
   * fallback that decides whether this chat belongs to a stage role at all.
   */
  skills?: readonly string[];
};

const STAGE_SKILL = 'product-lifecycle';

/**
 * Whether this chat may decide the given stage.
 *
 * With a known role, only its own stages qualify. Without one, the stage's
 * single owner is accepted — but only inside a conversation that actually
 * carries the stage skill, so an ordinary chat in the same project cannot
 * approve anything.
 */
export function canDecideStage(
  role: string | undefined,
  stage: ProductWorkflowStage,
  context: StageVerdictContext = {}
): boolean {
  const roleId = productRoleId(role);
  if (roleId) return OWNED[roleId].includes(stage);
  if (!context.skills?.includes(STAGE_SKILL)) return false;
  return STAGE_OWNER.has(stage);
}

/**
 * The backend refuses any new turn while a stage is waiting for the user. That
 * refusal arrives as an opaque internal error; this is the only stable part of
 * its text, and the sender uses it to say what actually happened.
 */
export function isStageGateError(message: string): boolean {
  return message.includes('Open Project progress and complete the current document review');
}

/**
 * The user's own message is the decision, but only while the stage is actually
 * waiting.
 *
 * There is deliberately no "remember it for later" branch: an approval typed
 * before the agent submitted would then fire the moment the stage enters
 * review, which approves a document the user never saw. If nothing is waiting,
 * the message just goes through as conversation and the caller says so.
 */
export async function applyChatStageVerdict(
  workspace: string,
  role: string | undefined,
  input: string,
  context: StageVerdictContext = {}
): Promise<StageVerdictOutcome | null> {
  const verdict = chatStageVerdict(input);
  if (!verdict) return null;
  const roleId = productRoleId(role);
  // Research never gates on approval; a role we cannot identify and cannot
  // place in a stage conversation is just a normal chat.
  if (roleId && OWNED[roleId].length === 0) return null;
  if (!roleId && !context.skills?.includes(STAGE_SKILL)) return null;

  const record = await ipcBridge.product.status.invoke({ workspace });
  // No workflow in this project: "同意" is just agreement with whatever the
  // agent said, and answering it with a workflow notice would be noise.
  if (!record.workflow) return null;
  const stage = record.workflow.current_stage;
  if (stage === 'completed') return { status: 'not-review' };
  if (!canDecideStage(role, stage, context)) {
    return roleId ? { status: 'not-review' } : null;
  }

  const waiting = record.workflow.stages?.[stage]?.status === 'review' && !!record.version;
  if (!waiting || !record.version) return { status: 'not-review' };

  await ipcBridge.product.workflow.invoke({
    workspace,
    version: record.version,
    revision: record.workflow.revision,
    stage,
    action: verdict.action,
    ...(verdict.action === 'reject' ? { reason: verdict.reason } : {}),
  });
  return { status: 'applied', stage, action: verdict.action };
}
