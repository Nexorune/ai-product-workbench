use super::service;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::{Connection, SqliteConnection, sqlite::SqliteConnectOptions};

async fn fixture() -> (tempfile::TempDir, String) {
    let dir = tempfile::tempdir().unwrap();
    let result = service::create(dir.path().to_str().unwrap(), "demo", "Build a useful product", false)
        .await
        .unwrap();
    (dir, result["workspace"].as_str().unwrap().into())
}
async fn register(workspace: &str) {
    let root = std::path::Path::new(workspace);
    std::fs::create_dir(root.join("product")).unwrap();
    let mut conn = SqliteConnection::connect_with(
        &SqliteConnectOptions::new().filename(root.join(".product-manager/state.sqlite3")),
    )
    .await
    .unwrap();
    let text: String = sqlx::query_scalar("SELECT payload FROM state WHERE id=1")
        .fetch_one(&mut conn)
        .await
        .unwrap();
    let mut state: Value = serde_json::from_str(&text).unwrap();
    let mut docs = json!({});
    for (key, name) in [("prd", "PRD.md"), ("acceptance", "ACCEPTANCE.md")] {
        let content = format!("# {name}\nReviewed document");
        std::fs::write(root.join("product").join(name), &content).unwrap();
        docs[key] = json!({"path":format!("product/{name}"),"content":content,"sha256":format!("{:x}",Sha256::digest(content.as_bytes()))});
    }
    // This fixture exercises the backward-compatible legacy confirmation API.
    state.as_object_mut().unwrap().remove("workflow");
    state["spec"] = docs;
    state["version"] = json!(2);
    sqlx::query("UPDATE state SET payload=? WHERE id=1")
        .bind(state.to_string())
        .execute(&mut conn)
        .await
        .unwrap();
}
#[tokio::test]
async fn status_does_not_initialize_an_untracked_folder() {
    let dir = tempfile::tempdir().unwrap();
    let status = service::status(dir.path().to_str().unwrap()).await.unwrap();
    assert_eq!(status, json!({"initialized":false}));
    assert!(!dir.path().join(".product-manager").exists());
}
#[tokio::test]
async fn refuses_stale_or_changed_specifications() {
    let (_dir, workspace) = fixture().await;
    assert!(service::confirm(&workspace, 1, "user").await.is_err());
    register(&workspace).await;
    assert!(service::confirm(&workspace, 1, "user").await.is_err());
    std::fs::write(std::path::Path::new(&workspace).join("product/PRD.md"), "changed").unwrap();
    assert!(service::confirm(&workspace, 2, "user").await.is_err());
    assert_eq!(service::status(&workspace).await.unwrap()["spec_current"], false);
}
#[tokio::test]
async fn confirmation_persists_and_repeated_click_does_not_duplicate_history() {
    let (_dir, workspace) = fixture().await;
    register(&workspace).await;
    service::confirm(&workspace, 2, "user").await.unwrap();
    service::confirm(&workspace, 2, "user").await.unwrap();
    let state = service::status(&workspace).await.unwrap();
    assert_eq!(state["confirmed_version"], 2);
    assert_eq!(state["history"].as_array().unwrap().len(), 1);
}
#[tokio::test]
async fn create_rejects_traversal_and_existing_directory() {
    let (dir, _workspace) = fixture().await;
    for name in ["../escape", "demo", ".", "a/b", "a\\b"] {
        assert!(
            service::create(dir.path().to_str().unwrap(), name, "idea", false)
                .await
                .is_err()
        );
    }
}
#[tokio::test]
async fn in_place_initializes_the_chosen_folder_without_nesting() {
    // The folder the user picked is the project. Creating a child named after
    // the project is exactly the `写作/写作` nesting this mode exists to avoid.
    let dir = tempfile::tempdir().unwrap();
    let chosen = dir.path().join("写作");
    std::fs::create_dir(&chosen).unwrap();
    std::fs::write(chosen.join("existing.md"), "already here").unwrap();
    let result = service::create(chosen.to_str().unwrap(), "写作", "idea", true)
        .await
        .unwrap();
    let workspace = std::path::PathBuf::from(result["workspace"].as_str().unwrap());
    assert_eq!(workspace, std::fs::canonicalize(&chosen).unwrap());
    assert!(!chosen.join("写作").exists());
    // Initializing in place must leave the user's own files untouched.
    assert!(chosen.join("existing.md").exists());
    let state = service::status(chosen.to_str().unwrap()).await.unwrap();
    assert_eq!(state["initialized"], true);
    assert_eq!(state["title"], "写作");
}
#[tokio::test]
async fn in_place_refuses_a_folder_that_is_already_a_project() {
    let (_dir, workspace) = fixture().await;
    assert!(service::create(&workspace, "demo", "idea", true).await.is_err());
}
#[tokio::test]
async fn in_place_accepts_names_that_are_not_valid_path_segments() {
    // In place the name is a title, never a path segment, so the sub-folder
    // rules (no separators, no leading dot) must not apply.
    let dir = tempfile::tempdir().unwrap();
    let state = service::create(dir.path().to_str().unwrap(), ".env 配置/管理", "idea", true)
        .await
        .unwrap();
    assert!(state["workspace"].is_string());
    assert!(
        service::create(dir.path().to_str().unwrap(), "  ", "idea", true)
            .await
            .is_err()
    );
}
#[cfg(unix)]
#[tokio::test]
async fn refuses_symlinked_state_storage() {
    let dir = tempfile::tempdir().unwrap();
    let outside = tempfile::tempdir().unwrap();
    std::os::unix::fs::symlink(outside.path(), dir.path().join(".product-manager")).unwrap();
    assert!(service::status(dir.path().to_str().unwrap()).await.is_err());
}
