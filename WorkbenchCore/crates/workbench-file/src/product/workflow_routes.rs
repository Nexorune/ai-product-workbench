//! HTTP transformation for user-controlled workflow transitions.
#![allow(clippy::disallowed_types)] // HTTP boundary maps domain errors to API responses.

use workbench_api_types::{ApiResponse, ProductWorkflowRequest};
use workbench_auth::CurrentUser;
use workbench_common::ApiError;
use axum::extract::{Extension, Json};
use serde_json::Value;

use super::workflow::{self, ProductWorkflowError};

pub(crate) async fn workflow(
    Extension(user): Extension<CurrentUser>,
    Json(request): Json<ProductWorkflowRequest>,
) -> Result<Json<ApiResponse<Value>>, ApiError> {
    let result = workflow::change(request, &user.id).await.map_err(|error| match error {
        ProductWorkflowError::Invalid(message) => ApiError::BadRequest(message),
        ProductWorkflowError::Stale => ApiError::Conflict(error.to_string()),
        ProductWorkflowError::Storage => ApiError::Internal(error.to_string()),
    })?;
    Ok(Json(ApiResponse::ok(result)))
}
