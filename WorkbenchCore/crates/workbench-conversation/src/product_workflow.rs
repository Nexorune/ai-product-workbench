//! Composition-injected preflight for the explicit product-development assistant.

use workbench_db::models::ConversationRow;
use serde_json::Value;
use tracing::warn;

use crate::{ConversationError, ConversationService};

/// Validate a development workspace without coupling conversation to a peer domain.
/// This gates task dispatch, not arbitrary filesystem access inside an agent engine.
#[async_trait::async_trait]
pub trait ProductDevelopmentGuard: Send + Sync {
    async fn validate(&self, workspace: &str) -> Result<ProductDevelopmentPermit, String>;
}

/// Bind queued work to its admitted phase. Revision is deliberately excluded:
/// recording new evidence within the same attempt must not invalidate the task.
#[derive(Clone, Debug, PartialEq, Eq, serde::Deserialize)]
pub struct ProductDevelopmentPermit {
    pub stage: String,
    pub version: i64,
    pub attempt: i64,
    #[serde(default)]
    pub workspace: String,
}

fn is_developer(id: &str) -> bool {
    id == "product-developer" || id == "builtin-product-developer"
}

impl ConversationService {
    pub(crate) async fn validate_product_development_row(
        &self,
        row: &ConversationRow,
    ) -> Result<Option<ProductDevelopmentPermit>, ConversationError> {
        let snapshot = self
            .conversation_repo()
            .get_assistant_snapshot(&row.user_id, &row.id)
            .await?;
        let extra: Value = serde_json::from_str(&row.extra).unwrap_or(Value::Null);
        // The persisted identity wins over legacy extra fields: a changed display
        // name or client-supplied routing hint must not change the dispatch policy.
        let assistant_id = snapshot.as_ref().map(|item| item.assistant_id.as_str()).or_else(|| {
            extra["assistant_snapshot"]["assistant_id"]
                .as_str()
                .or_else(|| extra["assistant_id"].as_str())
                .or_else(|| extra["preset_assistant_id"].as_str())
        });
        if !assistant_id.is_some_and(is_developer) {
            return Ok(None);
        }

        let workspace =
            crate::session_mentions::workspace_from_extra(&row.extra).ok_or_else(|| ConversationError::BadRequest {
                reason: "Choose the product project folder before starting development.".into(),
            })?;
        let guard = self
            .product_development_guard()
            .ok_or_else(|| ConversationError::BadRequest {
                reason:
                    "Product workflow validation is unavailable; open Project progress before starting development."
                        .into(),
            })?;
        guard
            .validate(&workspace)
            .await
            .map(|mut permit| {
                // Keep the admitted workspace aligned with the queued build options.
                permit.workspace = workspace;
                Some(permit)
            })
            .map_err(|reason| {
                // Only the lifecycle boundary is logged; no paths, documents or prompts.
                warn!(conversation_id = %row.id, "Product development task rejected by workflow preflight");
                ConversationError::BadRequest {
                    reason: format!(
                        "Open Project progress and complete the current document review or stage acceptance. {reason}"
                    ),
                }
            })
    }

    pub(crate) async fn validate_product_development_ticket(
        &self,
        user_id: &str,
        conversation_id: &str,
        expected: &Option<ProductDevelopmentPermit>,
    ) -> Result<(), ConversationError> {
        let current = self
            .validate_product_development_dispatch(user_id, conversation_id)
            .await?;
        if &current != expected {
            warn!(
                conversation_id,
                "Queued product task rejected after stage or attempt changed"
            );
            return Err(ConversationError::BadRequest {
                reason: "Product workspace, stage, version or acceptance attempt changed while this task was queued. Start a new task from Project progress.".into(),
            });
        }
        Ok(())
    }

    pub(crate) async fn validate_product_development_dispatch(
        &self,
        user_id: &str,
        conversation_id: &str,
    ) -> Result<Option<ProductDevelopmentPermit>, ConversationError> {
        let row = self
            .conversation_repo()
            .get(user_id, conversation_id)
            .await?
            .ok_or_else(|| ConversationError::NotFound {
                id: conversation_id.to_owned(),
            })?;
        self.validate_product_development_row(&row).await
    }
}
