//! Evidence and source-snapshot checks shared by review and developer dispatch.
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{collections::HashSet, path::Path};

use super::workflow::{STAGES, WorkflowError};

pub(super) const CHECKS: [&str; 10] = [
    "scope",
    "tests",
    "model",
    "quality",
    "secrets",
    "persistence",
    "responsive",
    "readme",
    "state",
    "evidence",
];
pub(super) fn required_documents(stage: &str) -> &'static [&'static str] {
    match stage {
        "requirements" => &["prd", "prd_checklist"],
        "technical" => &["prd", "technical", "acceptance", "plan"],
        "backend" => &["backend_plan", "interfaces"],
        "frontend" => &["frontend_adaptation", "frontend_plan"],
        "deployment" => &["deployment_plan"],
        "closeout" => &["readme", "closeout"],
        _ => &[],
    }
}
fn invalid(message: &str) -> WorkflowError {
    WorkflowError::Invalid(message.into())
}
fn bytes(root: &Path, snapshot: &Value, limit: u64) -> Result<Vec<u8>, WorkflowError> {
    let relative = snapshot["path"]
        .as_str()
        .ok_or_else(|| invalid("Missing artifact path"))?;
    if relative.trim().is_empty() || Path::new(relative).is_absolute() {
        return Err(invalid("Artifact must be inside the project"));
    }
    let path = root
        .join(relative)
        .canonicalize()
        .map_err(|_| invalid("Artifact is missing or inaccessible"))?;
    if !path.starts_with(root) || !path.is_file() {
        return Err(invalid("Artifact must be a file inside the project"));
    }
    let size = path
        .metadata()
        .map_err(|_| invalid("Could not inspect artifact"))?
        .len();
    if size == 0 || size > limit {
        return Err(invalid("Artifact is empty or exceeds its size limit"));
    }
    let data = std::fs::read(path).map_err(|_| invalid("Could not read artifact"))?;
    if data.len() as u64 > limit || snapshot["sha256"].as_str() != Some(format!("{:x}", Sha256::digest(&data)).as_str())
    {
        return Err(invalid("Artifact changed; reopen the affected stage and resubmit"));
    }
    Ok(data)
}
pub(super) fn document_current(root: &Path, snapshot: &Value) -> Result<(), WorkflowError> {
    let data = bytes(root, snapshot, 1_000_000)?;
    let content = std::str::from_utf8(&data).map_err(|_| invalid("Document must contain UTF-8 text"))?;
    if content.trim().is_empty() || snapshot["content"].as_str() != Some(content) {
        return Err(invalid("Document snapshot changed or is invalid"));
    }
    Ok(())
}
fn screenshot_current(root: &Path, snapshot: &Value) -> Result<(), WorkflowError> {
    let data = bytes(root, snapshot, 10_000_000)?;
    let png = data.len() >= 24 && data.starts_with(b"\x89PNG\r\n\x1a\n") && &data[12..16] == b"IHDR";
    let jpeg = data.len() >= 4 && data.starts_with(b"\xff\xd8\xff") && data.ends_with(b"\xff\xd9");
    let webp = data.len() >= 12 && data.starts_with(b"RIFF") && &data[8..12] == b"WEBP";
    if !png && !jpeg && !webp {
        return Err(invalid("Screenshot must be a PNG, JPEG or WebP image"));
    }
    Ok(())
}
fn allows_na(stage: &str, id: &str) -> bool {
    match stage {
        "requirements" | "technical" => !["scope", "state"].contains(&id),
        "backend" => ["quality", "responsive"].contains(&id),
        "closeout" => !["scope", "secrets", "state"].contains(&id),
        _ => false,
    }
}
pub(super) fn checklist(stage: &str, bundle: &Value) -> Result<(), WorkflowError> {
    let items = bundle["checklist"]
        .as_array()
        .ok_or_else(|| invalid("Submit the stage checklist"))?;
    if items.len() != CHECKS.len() {
        return Err(invalid("The stage checklist must contain all ten checks"));
    }
    let mut seen = HashSet::new();
    for item in items {
        let id = item["id"].as_str().unwrap_or_default();
        if !CHECKS.contains(&id) || !seen.insert(id) {
            return Err(invalid("Invalid or duplicate checklist item"));
        }
        match item["result"].as_str() {
            Some("yes") => (),
            Some("na")
                if allows_na(stage, id)
                    && item["reason"]
                        .as_str()
                        .is_some_and(|s| !s.trim().is_empty() && s.len() <= 2000) => {}
            _ => return Err(invalid("Unresolved checklist items prevent stage approval")),
        }
    }
    Ok(())
}
fn validations(state: &Value, stage: &str, attempt: i64) -> Result<(), WorkflowError> {
    let evidence = state["evidence"]
        .as_array()
        .ok_or_else(|| invalid("Record stage validation results"))?;
    for kind in ["test", "preview", "model"] {
        let latest = evidence.iter().rev().find(|item| {
            item["version"] == state["version"]
                && item["stage"] == stage
                && item["attempt"].as_i64() == Some(attempt)
                && item["kind"] == kind
        });
        if latest.is_none_or(|item| {
            item["status"] != "passed"
                || !item["detail"].as_str().is_some_and(|detail| !detail.trim().is_empty())
                || !item["at"].as_str().is_some_and(|at| !at.trim().is_empty())
        }) {
            return Err(invalid(
                "Stage test, preview and real-model results must all pass for this attempt",
            ));
        }
    }
    Ok(())
}
pub(super) fn stage_current(root: &Path, state: &Value, id: &str) -> Result<(), WorkflowError> {
    let stage = &state["workflow"]["stages"][id];
    let docs = stage["documents"]
        .as_object()
        .ok_or_else(|| invalid("Submit stage documents"))?;
    if docs.len() > 16 || required_documents(id).iter().any(|key| !docs.contains_key(*key)) {
        return Err(invalid("Required stage documents are missing"));
    }
    for snapshot in docs.values() {
        document_current(root, snapshot)?;
    }
    let bundle = &stage["bundle"];
    checklist(id, bundle)?;
    if id == "technical" {
        for key in required_documents(id) {
            if state["spec"][key].is_null() || state["spec"][key] != docs[*key] {
                return Err(invalid(
                    "Technical review must match all four registered specification documents",
                ));
            }
        }
    }
    if ["backend", "frontend", "deployment"].contains(&id) {
        screenshot_current(root, &bundle["screenshot"])?;
        document_current(root, &bundle["instructions"])?;
        validations(state, id, stage["attempt"].as_i64().unwrap_or_default())?;
    } else {
        if !bundle["screenshot"].is_null() {
            screenshot_current(root, &bundle["screenshot"])?;
        }
        if !bundle["instructions"].is_null() {
            document_current(root, &bundle["instructions"])?;
        }
    }
    if stage["attempt"].as_i64().is_none_or(|n| n < 1) {
        return Err(invalid("Invalid stage attempt"));
    }
    Ok(())
}
pub(super) fn check(root: &Path, state: &Value) -> Result<(), WorkflowError> {
    let wf = &state["workflow"];
    if !wf.is_object() {
        return Err(invalid("Open project progress and enable the staged workflow first"));
    }
    let version = state["version"]
        .as_i64()
        .filter(|n| *n > 0)
        .ok_or_else(|| invalid("Invalid project version"))?;
    if wf["schema"].as_i64() != Some(1)
        || wf["version"].as_i64() != Some(version)
        || wf["revision"].as_i64().is_none_or(|n| n < 1)
    {
        return Err(invalid(
            "Workflow version changed; review the current requirements again",
        ));
    }
    let current = wf["current_stage"].as_str().unwrap_or_default();
    let index = if current == "completed" {
        STAGES.len()
    } else {
        STAGES
            .iter()
            .position(|id| *id == current)
            .ok_or_else(|| invalid("Invalid workflow stage"))?
    };
    let stages = wf["stages"]
        .as_object()
        .ok_or_else(|| invalid("Invalid workflow stages"))?;
    if stages.len() != STAGES.len() {
        return Err(invalid("Workflow must contain all six stages"));
    }
    for (n, id) in STAGES.iter().enumerate() {
        let stage = &wf["stages"][id];
        if stage["attempt"].as_i64().is_none_or(|n| n < 1) {
            return Err(invalid("Invalid stage attempt"));
        }
        let status = stage["status"].as_str().unwrap_or_default();
        if n < index {
            if status != "approved"
                || !stage["approved_by"].as_str().is_some_and(|s| !s.trim().is_empty())
                || !stage["approved_at"].as_str().is_some_and(|s| !s.trim().is_empty())
            {
                return Err(invalid("Previous stages require explicit human approval"));
            }
        } else if n == index {
            if !["pending", "working", "review"].contains(&status) {
                return Err(invalid("Invalid current-stage status"));
            }
        } else if status != "pending" {
            return Err(invalid(
                "A later stage cannot start before the current stage is approved",
            ));
        }
        if n < index || status == "review" {
            stage_current(root, state, id)?;
        }
    }
    if index > 1 {
        for key in ["prd", "technical", "acceptance", "plan"] {
            document_current(root, &state["spec"][key])?;
        }
        if state["confirmed_version"].as_i64() != Some(version) {
            return Err(invalid(
                "The current technical specification requires human confirmation",
            ));
        }
    }
    Ok(())
}
pub(super) fn decorate(root: &Path, state: &mut Value) {
    if state["workflow"].is_null() {
        return;
    }
    let issues: Vec<String> = check(root, state)
        .err()
        .map(|e| vec![e.to_string()])
        .unwrap_or_default();
    state["workflow_current"] = Value::Bool(issues.is_empty());
    state["workflow_issues"] = serde_json::json!(issues);
}
