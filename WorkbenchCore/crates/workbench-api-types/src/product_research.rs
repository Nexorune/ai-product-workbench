use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ResearchFinding {
    pub id: String,
    pub title: String,
    pub detail: String,
    pub confidence: String,
    pub evidence: Vec<String>,
    pub selection: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ResearchReference {
    #[serde(default)]
    pub id: String,
    pub kind: String,
    pub name: String,
    pub target: String,
    pub question: String,
    pub status: String,
    pub summary: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub report_path: Option<String>,
    pub findings: Vec<ResearchFinding>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub created_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ResearchStatusRequest {
    pub workspace: String,
}
#[derive(Debug, Deserialize)]
pub struct ResearchSaveRequest {
    pub workspace: String,
    pub reference: ResearchReference,
}
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ResearchResponse {
    pub references: Vec<ResearchReference>,
}

/// Explicit user action on a version-bound product workflow.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProductWorkflowRequest {
    pub workspace: String,
    pub version: i64,
    #[serde(default)]
    pub revision: Option<i64>,
    pub action: String,
    #[serde(default)]
    pub stage: Option<String>,
    #[serde(default)]
    pub reason: Option<String>,
}
