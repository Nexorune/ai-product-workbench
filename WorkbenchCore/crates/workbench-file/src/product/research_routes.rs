#![allow(clippy::disallowed_types)] // API boundary maps domain errors to HTTP errors.

use super::research::{self, ResearchError};
use workbench_api_types::{ApiResponse, ResearchResponse, ResearchSaveRequest, ResearchStatusRequest};
use workbench_auth::CurrentUser;
use workbench_common::ApiError;
use axum::extract::{Extension, Json};

impl From<ResearchError> for ApiError {
    fn from(error: ResearchError) -> Self {
        match error {
            ResearchError::Invalid(message) => Self::BadRequest(message),
            ResearchError::Missing => Self::NotFound("Research reference not found".into()),
            ResearchError::Stale => Self::Conflict("Research changed; refresh before saving".into()),
            ResearchError::Busy => Self::Conflict("Research is being updated; retry shortly".into()),
            ResearchError::LegacyLock => Self::Conflict(error.to_string()),
            ResearchError::Storage => Self::Internal("Could not access research records".into()),
        }
    }
}
pub(crate) async fn research_status(
    Extension(_user): Extension<CurrentUser>,
    Json(req): Json<ResearchStatusRequest>,
) -> Result<Json<ApiResponse<ResearchResponse>>, ApiError> {
    Ok(Json(ApiResponse::ok(research::status(&req.workspace)?)))
}
pub(crate) async fn research_save(
    Extension(_user): Extension<CurrentUser>,
    Json(req): Json<ResearchSaveRequest>,
) -> Result<Json<ApiResponse<ResearchResponse>>, ApiError> {
    Ok(Json(ApiResponse::ok(research::save(&req.workspace, req.reference)?)))
}
