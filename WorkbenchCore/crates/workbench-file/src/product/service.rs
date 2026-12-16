use workbench_common::ApiError;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::{Connection, SqliteConnection, sqlite::SqliteConnectOptions};
use std::path::{Path, PathBuf};

fn bad(message: &str) -> ApiError {
    ApiError::BadRequest(message.into())
}
fn internal(error: impl std::fmt::Display) -> ApiError {
    tracing::warn!(%error, "product record operation failed");
    ApiError::Internal("Could not access the product record".into())
}
pub(super) fn root(workspace: &str) -> Result<PathBuf, ApiError> {
    if workspace.trim().is_empty() {
        return Err(bad("Choose a project directory"));
    }
    let path = std::fs::canonicalize(workspace).map_err(internal)?;
    if !path.is_dir() {
        return Err(bad("Workspace must be a directory"));
    }
    Ok(path)
}
pub(super) fn database_path(root: &Path) -> Result<PathBuf, ApiError> {
    let directory = root.join(".product-manager");
    let file = directory.join("state.sqlite3");
    // Match the skill's refusal to follow a state-store symlink.
    for path in [&directory, &file] {
        if std::fs::symlink_metadata(path).is_ok_and(|m| m.file_type().is_symlink()) {
            return Err(bad("Product state must not be a symlink"));
        }
    }
    Ok(file)
}
pub(super) async fn connect(path: &Path, create: bool, readonly: bool) -> Result<SqliteConnection, ApiError> {
    SqliteConnection::connect_with(
        &SqliteConnectOptions::new()
            .filename(path)
            .create_if_missing(create)
            .read_only(readonly)
            .busy_timeout(std::time::Duration::from_secs(10)),
    )
    .await
    .map_err(internal)
}
pub(super) fn current_spec(root: &Path, state: &Value) -> bool {
    let Some(spec) = state["spec"].as_object() else {
        return false;
    };
    if !spec.contains_key("prd") || !spec.contains_key("acceptance") {
        return false;
    }
    spec.values().all(|doc| {
        let Some(relative) = doc["path"].as_str() else {
            return false;
        };
        let Ok(path) = std::fs::canonicalize(root.join(relative)) else {
            return false;
        };
        if !path.starts_with(root) || !path.is_file() {
            return false;
        }
        if std::fs::metadata(&path).map_or(true, |m| m.len() > 1_000_000) {
            return false;
        }
        let Ok(bytes) = std::fs::read(path) else {
            return false;
        };
        let digest = format!("{:x}", Sha256::digest(bytes));
        doc["sha256"].as_str() == Some(digest.as_str())
    })
}
pub(super) async fn read(conn: &mut SqliteConnection) -> Result<Value, ApiError> {
    let payload: Option<String> = sqlx::query_scalar("SELECT payload FROM state WHERE id=1")
        .fetch_optional(conn)
        .await
        .map_err(internal)?;
    serde_json::from_str(&payload.ok_or_else(|| bad("Project is not initialized"))?).map_err(internal)
}
pub(super) async fn status(workspace: &str) -> Result<Value, ApiError> {
    let root = root(workspace)?;
    let file = database_path(&root)?;
    if !file.exists() {
        return Ok(json!({"initialized": false}));
    }
    let mut conn = connect(&file, false, true).await?;
    let mut state = read(&mut conn).await?;
    state["initialized"] = json!(true);
    state["spec_current"] = json!(current_spec(&root, &state));
    super::workflow_validation::decorate(&root, &mut state);
    Ok(state)
}
pub(super) async fn confirm(workspace: &str, version: i64, user: &str) -> Result<Value, ApiError> {
    let root = root(workspace)?;
    let file = database_path(&root)?;
    let mut conn = connect(&file, false, false).await?;
    let mut tx = conn.begin_with("BEGIN IMMEDIATE").await.map_err(internal)?;
    let mut state = read(&mut tx).await?;
    if state["workflow"].is_object() {
        return Err(bad(
            "Use the technical stage review to confirm this workflow specification",
        ));
    }
    if state["version"].as_i64() != Some(version) || !current_spec(&root, &state) {
        return Err(bad("Specification changed; refresh and review the current version"));
    }
    // Confirmation is an explicit UI action; never synthesize it from an agent message.
    if state["confirmed_version"].as_i64() != Some(version) {
        state["confirmed_version"] = json!(version);
        let at = chrono::Utc::now().to_rfc3339();
        state["history"].as_array_mut().ok_or_else(|| bad("Invalid project history"))?.push(json!({
            "action": "confirm", "version": version, "at": at,
            "evidence": "User confirmed the displayed PRD and acceptance criteria in the project view", "user_id": user
        }));
        state["updated_at"] = json!(at);
        sqlx::query("UPDATE state SET payload=? WHERE id=1")
            .bind(state.to_string())
            .execute(&mut *tx)
            .await
            .map_err(internal)?;
    }
    tx.commit().await.map_err(internal)?;
    state["initialized"] = json!(true);
    state["spec_current"] = json!(true);
    Ok(state)
}
/// Create a project, either inside the chosen folder or *as* the chosen folder.
///
/// `in_place` exists because the two readings of "choose a folder" are both
/// legitimate and the product cannot guess which one the user meant. With
/// `in_place = false` the selection is a parent and a new child folder is
/// created under it; with `in_place = true` the selection *is* the project and
/// `name` is only the title. Offering the parent reading alone produced nested
/// `写作/写作` directories whenever the user had already made the folder — the
/// common case, since the folder picker invites exactly that.
pub(super) async fn create(parent: &str, name: &str, idea: &str, in_place: bool) -> Result<Value, ApiError> {
    let parent = root(parent)?;
    let name = name.trim();
    if name.is_empty() || name.len() > 120 || name.contains('\0') {
        return Err(bad("Enter a valid project name"));
    }
    // Only the sub-folder mode turns the name into a path segment, so only it
    // has to reject separators, dot-entries and hidden names. In place, the
    // name is a label and may be anything printable the user likes.
    if !in_place && (name == "." || name == ".." || name.contains(['/', '\\']) || name.starts_with('.')) {
        return Err(bad("Enter a valid project folder name"));
    }
    // An empty idea is legitimate: the home input may be blank when the folder is
    // created, and the first planning chat fills it in. Only the size is bounded,
    // because it is stored inline in the state record.
    if idea.len() > 20_000 {
        return Err(bad("Product idea must be at most 20000 bytes"));
    }
    let workspace = if in_place {
        // `root()` already proved the selection exists and is a directory.
        // Refuse to take over a folder that is already a project: silently
        // adopting it would discard its version history and approvals.
        if database_path(&parent)?.exists() {
            return Err(bad("This folder is already a project; open it instead of creating a new one"));
        }
        parent
    } else {
        let workspace = parent.join(name);
        // Never merge into or overwrite an existing directory.
        std::fs::create_dir(&workspace)
            .map_err(|_| bad("Cannot create folder; check the name, parent and whether it already exists"))?;
        workspace
    };
    let directory = workspace.join(".product-manager");
    // `create_dir_all` rather than `create_dir`: in place, the state directory
    // may already exist from an interrupted attempt even though the state file
    // (checked above) does not.
    std::fs::create_dir_all(&directory).map_err(internal)?;
    let mut conn = connect(&directory.join("state.sqlite3"), true, false).await?;
    let mut state = json!({"title": name, "idea": idea.trim(), "version": 1, "confirmed_version": null,
        "spec": null, "decisions": {}, "history": [], "evidence": [], "created_at": chrono::Utc::now().to_rfc3339()});
    state["workflow"] = super::workflow::initial(1);
    sqlx::query("CREATE TABLE state (id INTEGER PRIMARY KEY, payload TEXT NOT NULL)")
        .execute(&mut conn)
        .await
        .map_err(internal)?;
    sqlx::query("INSERT INTO state VALUES(1,?)")
        .bind(state.to_string())
        .execute(&mut conn)
        .await
        .map_err(internal)?;
    Ok(json!({"workspace": workspace.to_string_lossy()}))
}
