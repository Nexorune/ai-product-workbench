//! Workspace product records shared with the product-lifecycle skill.
mod research;
mod research_routes;
mod service;
mod workflow;
mod workflow_routes;
mod workflow_validation;
pub(crate) use research_routes::{research_save, research_status};
pub use workflow::{ProductWorkflowError, validate_product_development};
pub(crate) use workflow_routes::workflow;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod workflow_tests;

use workbench_api_types::ApiResponse;
use workbench_auth::CurrentUser;
use workbench_common::ApiError;
use axum::extract::{Extension, Json};
use serde::Deserialize;
use serde_json::Value;

#[derive(Deserialize)]
pub(crate) struct WorkspaceRequest {
    workspace: String,
}
#[derive(Deserialize)]
pub(crate) struct ConfirmRequest {
    workspace: String,
    version: i64,
}
#[derive(Deserialize)]
pub(crate) struct CreateRequest {
    parent: String,
    name: String,
    idea: String,
    /// Treat `parent` as the project folder itself instead of its container.
    /// Defaults to false so older clients keep the sub-folder behaviour.
    #[serde(default)]
    in_place: bool,
}

pub(crate) async fn status(
    Extension(_user): Extension<CurrentUser>,
    Json(req): Json<WorkspaceRequest>,
) -> Result<Json<ApiResponse<Value>>, ApiError> {
    Ok(Json(ApiResponse::ok(service::status(&req.workspace).await?)))
}
pub(crate) async fn confirm(
    Extension(user): Extension<CurrentUser>,
    Json(req): Json<ConfirmRequest>,
) -> Result<Json<ApiResponse<Value>>, ApiError> {
    Ok(Json(ApiResponse::ok(
        service::confirm(&req.workspace, req.version, &user.id).await?,
    )))
}
pub(crate) async fn create(
    Extension(_user): Extension<CurrentUser>,
    Json(req): Json<CreateRequest>,
) -> Result<Json<ApiResponse<Value>>, ApiError> {
    Ok(Json(ApiResponse::ok(
        service::create(&req.parent, &req.name, &req.idea, req.in_place).await?,
    )))
}
