//! File-backed research shared with the shipped Python helper; no product confirmation writes.
use workbench_api_types::{ResearchReference, ResearchResponse};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};

#[derive(Debug, thiserror::Error)]
pub(super) enum ResearchError {
    #[error("{0}")]
    Invalid(String),
    #[error("Research reference not found")]
    Missing,
    #[error("Research store busy")]
    Busy,
    #[error("Legacy research lock directory exists; stop all old writers and verify it is unused before removing it")]
    LegacyLock,
    #[error("Research changed; refresh before saving")]
    Stale,
    #[error("Could not access research records")]
    Storage,
}
type Result<T> = std::result::Result<T, ResearchError>;
fn invalid(message: &str) -> ResearchError {
    ResearchError::Invalid(message.into())
}
fn safe_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 80 && id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
}
fn text(value: &str, limit: usize, required: bool) -> Result<()> {
    if value.len() > limit || value.contains('\0') || (required && value.trim().is_empty()) {
        return Err(invalid("Invalid or oversized research text"));
    }
    Ok(())
}
fn validate(reference: &ResearchReference) -> Result<()> {
    if !["source", "website", "app", "report"].contains(&reference.kind.as_str()) {
        return Err(invalid("Invalid research kind"));
    }
    if !["pending", "analyzing", "partial", "completed", "failed"].contains(&reference.status.as_str()) {
        return Err(invalid("Invalid research status"));
    }
    if !reference.id.is_empty() && !safe_id(&reference.id) {
        return Err(invalid("Invalid research id"));
    }
    text(&reference.name, 300, true)?;
    text(&reference.target, 4096, true)?;
    if reference.kind == "website"
        && !(reference.target.starts_with("https://") || reference.target.starts_with("http://"))
    {
        return Err(invalid("Website reference requires an HTTP URL"));
    }
    text(&reference.question, 20000, false)?;
    text(&reference.summary, 50000, false)?;
    if let Some(path) = &reference.report_path
        && (reference.id.is_empty() || path != &format!("research/reports/{}.md", reference.id))
    {
        return Err(invalid("Invalid research report path"));
    }
    if reference.findings.len() > 100 {
        return Err(invalid("Too many research findings"));
    }
    let mut ids = std::collections::HashSet::new();
    for finding in &reference.findings {
        if !safe_id(&finding.id) || !ids.insert(&finding.id) {
            return Err(invalid("Invalid or duplicate finding id"));
        }
        text(&finding.title, 500, true)?;
        text(&finding.detail, 20000, false)?;
        if !["observed", "inferred", "unknown"].contains(&finding.confidence.as_str()) {
            return Err(invalid("Invalid finding confidence"));
        }
        if !["none", "candidate", "adopted", "deferred", "rejected"].contains(&finding.selection.as_str()) {
            return Err(invalid("Invalid finding selection"));
        }
        if finding.evidence.len() > 30 {
            return Err(invalid("Too many evidence references"));
        }
        for evidence in &finding.evidence {
            text(evidence, 4096, true)?;
        }
        if finding.confidence == "observed" && finding.evidence.is_empty() {
            return Err(invalid("Observed findings require evidence"));
        }
    }
    Ok(())
}
fn directory(workspace: &str) -> Result<PathBuf> {
    if workspace.trim().is_empty() {
        return Err(invalid("Choose a project directory"));
    }
    let root = fs::canonicalize(workspace).map_err(|_| invalid("Workspace directory not found"))?;
    if !root.is_dir() {
        return Err(invalid("Workspace must be a directory"));
    }
    let dir = root.join("research");
    for path in [&dir, &dir.join("references.json"), &dir.join(".references-lock")] {
        if fs::symlink_metadata(path).is_ok_and(|m| m.file_type().is_symlink()) {
            return Err(invalid("Research store must not be a symlink"));
        }
    }
    Ok(dir)
}
fn read(dir: &Path) -> Result<ResearchResponse> {
    let file = dir.join("references.json");
    match fs::metadata(&file) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(ResearchResponse::default()),
        Ok(meta) if meta.is_file() && meta.len() <= 8_000_000 => {}
        _ => return Err(invalid("Invalid or oversized research store")),
    }
    let state: ResearchResponse = serde_json::from_slice(&fs::read(file).map_err(|_| ResearchError::Storage)?)
        .map_err(|_| invalid("Invalid research store JSON"))?;
    if state.references.len() > 200 {
        return Err(invalid("Too many research references"));
    }
    let mut ids = std::collections::HashSet::new();
    for reference in &state.references {
        validate(reference)?;
        if !safe_id(&reference.id) || !ids.insert(&reference.id) {
            return Err(invalid("Invalid or duplicate research id"));
        }
    }
    Ok(state)
}
fn lock(dir: &Path) -> Result<fs::File> {
    let path = dir.join(".references-lock");
    if fs::symlink_metadata(&path).is_ok_and(|m| m.file_type().is_symlink()) {
        return Err(invalid("Research store must not be a symlink"));
    }
    if path.is_dir() {
        return Err(ResearchError::LegacyLock);
    }
    if path.exists() && !path.is_file() {
        return Err(invalid("Research lock must be a regular file"));
    }
    // Never unlink the file: both runtimes must lock the same inode.
    // The OS releases this lock when the handle closes or its process exits.
    let file = fs::OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(path)
        .map_err(|_| ResearchError::Storage)?;
    file.try_lock().map_err(|error| match error {
        fs::TryLockError::WouldBlock => ResearchError::Busy,
        fs::TryLockError::Error(_) => ResearchError::Storage,
    })?;
    Ok(file)
}
pub(super) fn status(workspace: &str) -> Result<ResearchResponse> {
    read(&directory(workspace)?)
}
pub(super) fn save(workspace: &str, mut reference: ResearchReference) -> Result<ResearchResponse> {
    validate(&reference)?;
    let dir = directory(workspace)?;
    if !dir.exists() {
        fs::create_dir(&dir).map_err(|_| ResearchError::Storage)?;
    }
    let _guard = lock(&dir)?;
    let mut state = read(&dir)?;
    let now = chrono::Utc::now().to_rfc3339();
    let expected_updated_at = reference.updated_at.clone();
    reference.updated_at = Some(now.clone());
    if reference.id.is_empty() {
        if state.references.len() >= 200 {
            return Err(invalid("Too many research references"));
        }
        reference.id = format!(
            "ref-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map_err(|_| ResearchError::Storage)?
                .as_nanos()
        );
        reference.created_at = Some(now);
        state.references.push(reference);
    } else {
        let previous = state
            .references
            .iter_mut()
            .find(|r| r.id == reference.id)
            .ok_or(ResearchError::Missing)?;
        if expected_updated_at.as_deref().is_some_and(|value| !value.is_empty())
            && expected_updated_at != previous.updated_at
        {
            return Err(ResearchError::Stale);
        }
        reference.created_at = previous.created_at.clone();
        if reference.report_path.is_none() {
            reference.report_path = previous.report_path.clone();
        }
        *previous = reference;
    }
    let bytes = serde_json::to_vec_pretty(&state).map_err(|_| ResearchError::Storage)?;
    if bytes.len() > 8_000_000 {
        return Err(invalid("Research store exceeds size limit"));
    }
    let tmp = dir.join(format!(
        ".references-{}-{}.tmp",
        std::process::id(),
        chrono::Utc::now().timestamp_nanos_opt().unwrap_or_default()
    ));
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&tmp)
        .map_err(|_| ResearchError::Storage)?;
    let result = file
        .write_all(&bytes)
        .and_then(|_| file.sync_all())
        .and_then(|_| fs::rename(&tmp, dir.join("references.json")))
        .map_err(|_| ResearchError::Storage);
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result?;
    Ok(state)
}

#[cfg(test)]
mod tests;
