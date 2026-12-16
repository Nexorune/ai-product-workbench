//! Deterministic phase transitions for the shipped product-development workflow.
use workbench_api_types::ProductWorkflowRequest;
use serde_json::{Value, json};
use sqlx::Connection;

use super::{service, workflow_validation as validation};

pub(super) const STAGES: [&str; 6] = [
    "requirements",
    "technical",
    "backend",
    "frontend",
    "deployment",
    "closeout",
];

#[derive(Debug, thiserror::Error)]
pub enum ProductWorkflowError {
    #[error("{0}")]
    Invalid(String),
    #[error("Project or stage changed; refresh before continuing")]
    Stale,
    #[error("Could not access the project workflow")]
    Storage,
}
pub(super) use ProductWorkflowError as WorkflowError;
fn invalid(message: &str) -> WorkflowError {
    WorkflowError::Invalid(message.into())
}
fn storage(_: impl std::fmt::Display) -> WorkflowError {
    tracing::warn!("product workflow storage operation failed");
    WorkflowError::Storage
}
pub(super) fn fresh_stage(attempt: i64) -> Value {
    json!({"status":"pending", "attempt":attempt, "documents":{}})
}
pub(super) fn initial(version: i64) -> Value {
    let stages: serde_json::Map<String, Value> = STAGES.iter().map(|id| ((*id).into(), fresh_stage(1))).collect();
    json!({"schema":1,"version":version,"revision":1,"current_stage":"requirements","stages":stages})
}
fn archive(state: &mut Value, action: &str, stage: &str, user: &str) -> Result<(), WorkflowError> {
    let workflow = state["workflow"].clone();
    let version = state["version"].clone();
    state["history"]
        .as_array_mut()
        .ok_or_else(|| invalid("Invalid project history"))?
        .push(json!({
            "action":action,"stage":stage,"version":version,"workflow":workflow,"user_id":user,
            "at":chrono::Utc::now().to_rfc3339()
        }));
    Ok(())
}
fn reason(request: &ProductWorkflowRequest) -> Result<&str, WorkflowError> {
    request
        .reason
        .as_deref()
        .filter(|v| !v.trim().is_empty() && v.len() <= 2000)
        .ok_or_else(|| invalid("Explain why this stage needs changes"))
}
fn apply(
    root: &std::path::Path,
    state: &mut Value,
    request: &ProductWorkflowRequest,
    user: &str,
) -> Result<(), WorkflowError> {
    if request.version < 1 || state["version"].as_i64() != Some(request.version) {
        return Err(WorkflowError::Stale);
    }
    if request.action == "enable" {
        if state["workflow"].is_object() {
            if state["workflow"]["version"] == state["version"] {
                return Ok(());
            }
            return Err(WorkflowError::Stale);
        }
        state["workflow"] = initial(request.version);
        archive(state, "workflow_enabled", "requirements", user)?;
        return Ok(());
    }
    let wf = &state["workflow"];
    if !wf.is_object() || wf["schema"] != 1 {
        return Err(invalid("Enable the staged workflow in project progress first"));
    }
    if wf["version"] != state["version"] || wf["revision"].as_i64() != request.revision {
        return Err(WorkflowError::Stale);
    }
    let revision = wf["revision"]
        .as_i64()
        .filter(|n| *n > 0)
        .ok_or_else(|| invalid("Invalid workflow revision"))?;
    let id = request
        .stage
        .as_deref()
        .ok_or_else(|| invalid("Choose a workflow stage"))?;
    let index = STAGES
        .iter()
        .position(|v| *v == id)
        .ok_or_else(|| invalid("Invalid workflow stage"))?;
    let current = wf["current_stage"].as_str().unwrap_or_default().to_owned();
    let status = wf["stages"][id]["status"].as_str().unwrap_or_default().to_owned();
    let attempt = wf["stages"][id]["attempt"]
        .as_i64()
        .filter(|n| *n > 0)
        .ok_or_else(|| invalid("Invalid stage attempt"))?;
    match request.action.as_str() {
        "start" => {
            validation::check(root, state)?;
            if current != id || !["pending", "working"].contains(&status.as_str()) {
                return Err(invalid("Only the current pending stage can start"));
            }
            if status == "working" {
                return Ok(());
            }
            archive(state, "workflow_started", id, user)?;
            state["workflow"]["stages"][id]["status"] = json!("working");
            if id == "deployment" {
                state["workflow"]["stages"][id]["started_by"] = json!(user);
            }
            state["workflow"]["stages"][id]["started_at"] = json!(chrono::Utc::now().to_rfc3339());
        }
        "approve" => {
            if current != id || status != "review" {
                return Err(invalid("Only the current submitted stage can be approved"));
            }
            validation::check(root, state)?;
            if user.trim().is_empty() {
                return Err(invalid("An authenticated reviewer is required"));
            }
            archive(state, "workflow_approved", id, user)?;
            state["workflow"]["stages"][id]["status"] = json!("approved");
            state["workflow"]["stages"][id]["approved_by"] = json!(user);
            state["workflow"]["stages"][id]["approved_at"] = json!(chrono::Utc::now().to_rfc3339());
            state["workflow"]["current_stage"] = json!(STAGES.get(index + 1).copied().unwrap_or("completed"));
            if id == "technical" {
                state["confirmed_version"] = state["version"].clone();
            }
        }
        "reject" => {
            if current != id || status != "review" {
                return Err(invalid("Only the current submitted stage can be returned"));
            }
            let feedback = reason(request)?.to_owned();
            archive(state, "workflow_rejected", id, user)?;
            let next_attempt = attempt.checked_add(1).ok_or_else(|| invalid("Invalid stage attempt"))?;
            state["workflow"]["stages"][id] = fresh_stage(next_attempt);
            state["workflow"]["stages"][id]["status"] = json!("working");
            state["workflow"]["stages"][id]["feedback"] = json!(feedback);
        }
        "reopen" => {
            let current_index = if current == "completed" {
                STAGES.len()
            } else {
                STAGES
                    .iter()
                    .position(|v| *v == current)
                    .ok_or_else(|| invalid("Invalid workflow stage"))?
            };
            if index > current_index {
                return Err(invalid("A future stage cannot be reopened"));
            }
            let feedback = reason(request)?.to_owned();
            archive(state, "workflow_reopened", id, user)?;
            for stage in &STAGES[index..] {
                let next_attempt = state["workflow"]["stages"][stage]["attempt"]
                    .as_i64()
                    .filter(|n| *n > 0)
                    .and_then(|n| n.checked_add(1))
                    .ok_or_else(|| invalid("Invalid stage attempt"))?;
                state["workflow"]["stages"][stage] = fresh_stage(next_attempt);
            }
            state["workflow"]["stages"][id]["feedback"] = json!(feedback);
            state["workflow"]["current_stage"] = json!(id);
            if index <= 1 {
                state["confirmed_version"] = Value::Null;
            }
        }
        _ => return Err(invalid("Unknown workflow action")),
    }
    state["workflow"]["revision"] = json!(
        revision
            .checked_add(1)
            .ok_or_else(|| invalid("Invalid workflow revision"))?
    );
    Ok(())
}
pub(super) async fn change(request: ProductWorkflowRequest, user: &str) -> Result<Value, WorkflowError> {
    let root = service::root(&request.workspace).map_err(|_| invalid("Choose an existing project directory"))?;
    let path = service::database_path(&root).map_err(|_| invalid("Invalid project state storage"))?;
    if !path.is_file() {
        return Err(invalid("Initialize the project before enabling its workflow"));
    }
    let mut conn = service::connect(&path, false, false).await.map_err(storage)?;
    let mut tx = conn.begin_with("BEGIN IMMEDIATE").await.map_err(storage)?;
    let mut state = service::read(&mut tx).await.map_err(storage)?;
    apply(&root, &mut state, &request, user)?;
    state["updated_at"] = json!(chrono::Utc::now().to_rfc3339());
    sqlx::query("UPDATE state SET payload=? WHERE id=1")
        .bind(state.to_string())
        .execute(&mut *tx)
        .await
        .map_err(storage)?;
    tx.commit().await.map_err(storage)?;
    let logged_stage = request.stage.as_deref().filter(|stage| STAGES.contains(stage));
    tracing::info!(action = %request.action, stage = ?logged_stage, version = request.version, revision = ?state["workflow"]["revision"], "product workflow transition");
    state["initialized"] = json!(true);
    state["spec_current"] = json!(service::current_spec(&root, &state));
    validation::decorate(&root, &mut state);
    Ok(state)
}

/// Validate a product-developer task before creating any agent runtime.
/// This checks phase/version/approval state; it does not sandbox arbitrary file access.
pub async fn validate_product_development(workspace: &str) -> Result<Value, ProductWorkflowError> {
    let root = service::root(workspace).map_err(|_| invalid("Choose an existing project directory"))?;
    let path = service::database_path(&root).map_err(|_| invalid("Invalid project state storage"))?;
    if !path.is_file() {
        return Err(invalid("Open project progress and enable the staged workflow first"));
    }
    let mut conn = service::connect(&path, false, true).await.map_err(storage)?;
    let state = service::read(&mut conn).await.map_err(storage)?;
    validation::check(&root, &state)?;
    let wf = &state["workflow"];
    let stage = wf["current_stage"].as_str().unwrap_or_default();
    if !["backend", "frontend", "deployment", "closeout"].contains(&stage) {
        return Err(invalid(
            "Complete requirements and technical review before starting development",
        ));
    }
    let status = wf["stages"][stage]["status"].as_str().unwrap_or_default();
    if !["pending", "working"].contains(&status) {
        return Err(invalid(
            "The stage is awaiting your review; approve or return it in project progress",
        ));
    }
    if stage == "deployment" && status != "working" {
        return Err(invalid(
            "Start deployment explicitly in project progress before issuing deployment tasks",
        ));
    }
    Ok(
        json!({"stage":stage,"version":state["version"],"revision":wf["revision"],"attempt":wf["stages"][stage]["attempt"]}),
    )
}
