use super::{service, workflow, workflow_validation as validation};
use workbench_api_types::ProductWorkflowRequest;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::path::Path;

async fn fixture() -> (tempfile::TempDir, String) {
    let dir = tempfile::tempdir().unwrap();
    let response = service::create(dir.path().to_str().unwrap(), "workflow", "Test phase boundaries", false)
        .await
        .unwrap();
    (dir, response["workspace"].as_str().unwrap().to_owned())
}
async fn load(root: &str) -> Value {
    let path = service::database_path(Path::new(root)).unwrap();
    let mut db = service::connect(&path, false, false).await.unwrap();
    service::read(&mut db).await.unwrap()
}
async fn save(root: &str, state: &Value) {
    let path = service::database_path(Path::new(root)).unwrap();
    let mut db = service::connect(&path, false, false).await.unwrap();
    sqlx::query("UPDATE state SET payload=? WHERE id=1")
        .bind(state.to_string())
        .execute(&mut db)
        .await
        .unwrap();
}
fn doc(root: &str, name: &str) -> Value {
    let path = Path::new(root).join(name);
    let content = format!("# {name}\nSynthetic workflow fixture, not real product acceptance.\n");
    std::fs::write(path, &content).unwrap();
    json!({"path":name,"content":content,"sha256":format!("{:x}",Sha256::digest(content.as_bytes()))})
}
async fn action(
    root: &str,
    name: &str,
    stage: &str,
    reason: Option<&str>,
) -> Result<Value, workflow::ProductWorkflowError> {
    let state = load(root).await;
    workflow::change(
        ProductWorkflowRequest {
            workspace: root.into(),
            version: state["version"].as_i64().unwrap(),
            revision: state["workflow"]["revision"].as_i64(),
            action: name.into(),
            stage: Some(stage.into()),
            reason: reason.map(str::to_owned),
        },
        "test-reviewer",
    )
    .await
}
async fn submit(root: &str, id: &str) {
    let mut state = load(root).await;
    let mut docs = json!({});
    for key in validation::required_documents(id) {
        docs[key] = if *key == "prd" && !state["workflow"]["stages"]["requirements"]["documents"]["prd"].is_null() {
            state["workflow"]["stages"]["requirements"]["documents"]["prd"].clone()
        } else {
            doc(root, &format!("{id}-{key}.md"))
        };
    }
    if id == "technical" {
        state["spec"] = docs.clone();
    }
    let mut bundle =
        json!({"checklist":validation::CHECKS.iter().map(|key|json!({"id":key,"result":"yes"})).collect::<Vec<_>>()});
    if ["backend", "frontend", "deployment"].contains(&id) {
        // Header fixture tests storage validation; it is never presented as a live screenshot.
        let bytes = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\0\x01\0\0\0\x01";
        let name = format!("{id}.png");
        std::fs::write(Path::new(root).join(&name), bytes).unwrap();
        bundle["screenshot"] = json!({"path":name,"sha256":format!("{:x}",Sha256::digest(bytes))});
        bundle["instructions"] = doc(root, &format!("{id}-instructions.md"));
        let version = state["version"].clone();
        let attempt = state["workflow"]["stages"][id]["attempt"].clone();
        for kind in ["test", "preview", "model"] {
            state["evidence"].as_array_mut().unwrap().push(json!({"stage":id,"attempt":attempt,"version":version,"kind":kind,"status":"passed","detail":"synthetic fixture","at":"test"}));
        }
    }
    state["workflow"]["stages"][id]["status"] = json!("review");
    state["workflow"]["stages"][id]["documents"] = docs;
    state["workflow"]["stages"][id]["bundle"] = bundle;
    state["workflow"]["stages"][id]["submitted_at"] = json!("test");
    state["workflow"]["revision"] = json!(state["workflow"]["revision"].as_i64().unwrap() + 1);
    save(root, &state).await;
}
async fn approve_through_technical(root: &str) {
    for id in ["requirements", "technical"] {
        action(root, "start", id, None).await.unwrap();
        submit(root, id).await;
        action(root, "approve", id, None).await.unwrap();
    }
}
#[tokio::test]
async fn all_six_stages_require_explicit_review_and_deployment_start() {
    let (_dir, root) = fixture().await;
    assert!(
        workflow::validate_product_development(&root)
            .await
            .unwrap_err()
            .to_string()
            .contains("technical review")
    );
    for id in workflow::STAGES {
        if id == "deployment" {
            assert!(
                workflow::validate_product_development(&root)
                    .await
                    .unwrap_err()
                    .to_string()
                    .contains("Start deployment explicitly")
            );
        }
        action(&root, "start", id, None).await.unwrap();
        if ["backend", "frontend", "deployment", "closeout"].contains(&id) {
            assert_eq!(
                workflow::validate_product_development(&root).await.unwrap()["stage"],
                id
            );
        }
        assert!(
            action(&root, "approve", id, None)
                .await
                .unwrap_err()
                .to_string()
                .contains("submitted stage")
        );
        submit(&root, id).await;
        if ["backend", "frontend", "deployment", "closeout"].contains(&id) {
            assert!(
                workflow::validate_product_development(&root)
                    .await
                    .unwrap_err()
                    .to_string()
                    .contains("awaiting your review")
            );
        }
        action(&root, "approve", id, None).await.unwrap();
    }
    assert_eq!(load(&root).await["workflow"]["current_stage"], "completed");
    assert!(workflow::validate_product_development(&root).await.is_err());
}
#[tokio::test]
async fn stale_revision_or_skipped_phase_is_transactionally_rejected() {
    let (_dir, root) = fixture().await;
    let before = load(&root).await;
    assert!(
        action(&root, "start", "frontend", None)
            .await
            .unwrap_err()
            .to_string()
            .contains("current pending")
    );
    let request = ProductWorkflowRequest {
        workspace: root.clone(),
        version: 1,
        revision: Some(0),
        action: "start".into(),
        stage: Some("requirements".into()),
        reason: None,
    };
    assert!(matches!(
        workflow::change(request, "user").await,
        Err(workflow::ProductWorkflowError::Stale)
    ));
    assert_eq!(before, load(&root).await);
}
#[tokio::test]
async fn legacy_confirmation_cannot_bypass_stage_review() {
    let (_dir, root) = fixture().await;
    submit(&root, "requirements").await;
    action(&root, "approve", "requirements", None).await.unwrap();
    submit(&root, "technical").await;
    assert!(
        service::confirm(&root, 1, "user")
            .await
            .unwrap_err()
            .to_string()
            .contains("technical stage review")
    );
    assert_ne!(load(&root).await["confirmed_version"], 1);
    assert!(workflow::validate_product_development(&root).await.is_err());
}
#[tokio::test]
async fn changed_prior_document_blocks_dispatch_and_start_until_reopened() {
    let (_dir, root) = fixture().await;
    approve_through_technical(&root).await;
    let state = load(&root).await;
    let name = state["spec"]["technical"]["path"].as_str().unwrap();
    std::fs::write(Path::new(&root).join(name), "Changed architecture").unwrap();
    assert!(
        workflow::validate_product_development(&root)
            .await
            .unwrap_err()
            .to_string()
            .contains("changed")
    );
    assert!(action(&root, "start", "backend", None).await.is_err());
    assert_eq!(service::status(&root).await.unwrap()["workflow_current"], false);
    action(&root, "reopen", "technical", Some("Review updated architecture"))
        .await
        .unwrap();
    let state = load(&root).await;
    assert_eq!(state["workflow"]["stages"]["requirements"]["status"], "approved");
    assert_eq!(state["workflow"]["current_stage"], "technical");
    assert!(state["confirmed_version"].is_null());
}
#[tokio::test]
async fn rejection_preserves_artifacts_and_requires_new_attempt_validation() {
    let (_dir, root) = fixture().await;
    approve_through_technical(&root).await;
    action(&root, "start", "backend", None).await.unwrap();
    submit(&root, "backend").await;
    assert!(action(&root, "reject", "backend", Some(" ")).await.is_err());
    action(&root, "reject", "backend", Some("Add a missing failure case"))
        .await
        .unwrap();
    let mut state = load(&root).await;
    assert_eq!(state["workflow"]["stages"]["backend"]["attempt"], 2);
    assert!(Path::new(&root).join("backend.png").is_file());
    assert!(state["history"].as_array().unwrap().iter().any(
        |item| item["action"] == "workflow_rejected" && item["workflow"]["stages"]["backend"]["bundle"].is_object()
    ));
    submit(&root, "backend").await;
    state = load(&root).await;
    state["evidence"]
        .as_array_mut()
        .unwrap()
        .retain(|item| item["stage"] != "backend" || item["attempt"] != 2);
    save(&root, &state).await;
    assert!(
        action(&root, "approve", "backend", None)
            .await
            .unwrap_err()
            .to_string()
            .contains("this attempt")
    );
}
#[tokio::test]
async fn incomplete_or_duplicate_checklist_and_pending_model_cannot_pass() {
    let (_dir, root) = fixture().await;
    approve_through_technical(&root).await;
    submit(&root, "backend").await;
    let valid = load(&root).await;
    for change in ["no", "duplicate", "model", "detail", "at"] {
        let mut state = valid.clone();
        match change {
            "no" => state["workflow"]["stages"]["backend"]["bundle"]["checklist"][0]["result"] = json!("no"),
            "duplicate" => state["workflow"]["stages"]["backend"]["bundle"]["checklist"][1]["id"] = json!("scope"),
            "detail" | "at" => state["evidence"].as_array_mut().unwrap().last_mut().unwrap()[change] = json!(" "),
            _ => state["evidence"].as_array_mut().unwrap().last_mut().unwrap()["status"] = json!("pending"),
        };
        save(&root, &state).await;
        assert!(action(&root, "approve", "backend", None).await.is_err(), "{change}");
    }
}
#[tokio::test]
async fn enabling_legacy_project_preserves_records_without_inventing_approval() {
    let (_dir, root) = fixture().await;
    let mut state = load(&root).await;
    state.as_object_mut().unwrap().remove("workflow");
    state["confirmed_version"] = json!(1);
    state["history"] = json!([{"action":"legacy"}]);
    save(&root, &state).await;
    assert!(
        workflow::validate_product_development(&root)
            .await
            .unwrap_err()
            .to_string()
            .contains("enable the staged workflow")
    );
    action(&root, "enable", "requirements", None).await.unwrap();
    let after = load(&root).await;
    assert_eq!(after["confirmed_version"], 1);
    assert_eq!(after["history"][0]["action"], "legacy");
    assert!(
        after["workflow"]["stages"]
            .as_object()
            .unwrap()
            .values()
            .all(|v| v["status"] == "pending")
    );
    assert!(workflow::validate_product_development(&root).await.is_err());
}
#[cfg(unix)]
#[tokio::test]
async fn external_symlinked_evidence_is_rejected_without_approval() {
    let (_dir, root) = fixture().await;
    approve_through_technical(&root).await;
    submit(&root, "backend").await;
    let other = tempfile::tempdir().unwrap();
    let file = other.path().join("outside.md");
    std::fs::write(&file, "private outside data").unwrap();
    std::fs::remove_file(Path::new(&root).join("backend-instructions.md")).unwrap();
    std::os::unix::fs::symlink(&file, Path::new(&root).join("backend-instructions.md")).unwrap();
    assert!(
        action(&root, "approve", "backend", None)
            .await
            .unwrap_err()
            .to_string()
            .contains("inside the project")
    );
    assert_eq!(load(&root).await["workflow"]["stages"]["backend"]["status"], "review");
}

#[tokio::test]
async fn malformed_pending_attempts_and_versions_cannot_enter_development() {
    let (_dir, root) = fixture().await;
    approve_through_technical(&root).await;
    let good = load(&root).await;
    for (stage, value) in [
        ("backend", json!(0)),
        ("frontend", json!(true)),
        ("closeout", json!(1.0)),
    ] {
        let mut state = good.clone();
        state["workflow"]["stages"][stage]["attempt"] = value;
        save(&root, &state).await;
        assert!(workflow::validate_product_development(&root).await.is_err(), "{stage}");
    }
    for value in [json!("1"), json!(true), json!(1.0), json!(0)] {
        let mut state = good.clone();
        state["version"] = value.clone();
        state["workflow"]["version"] = value.clone();
        state["confirmed_version"] = value;
        save(&root, &state).await;
        assert!(workflow::validate_product_development(&root).await.is_err());
    }
    for key in ["schema", "version", "revision"] {
        let mut state = good.clone();
        state["workflow"][key] = json!(1.0);
        save(&root, &state).await;
        assert!(workflow::validate_product_development(&root).await.is_err(), "{key}");
    }
    let mut state = good;
    state["confirmed_version"] = json!(1.0);
    save(&root, &state).await;
    assert!(workflow::validate_product_development(&root).await.is_err());
}

#[tokio::test]
async fn overflowing_counters_fail_without_mutating_project_state() {
    let (_dir, root) = fixture().await;
    submit(&root, "requirements").await;
    let good = load(&root).await;
    for counter in ["revision", "attempt"] {
        let mut state = good.clone();
        if counter == "revision" {
            state["workflow"]["revision"] = json!(i64::MAX);
        } else {
            state["workflow"]["stages"]["requirements"]["attempt"] = json!(i64::MAX);
        }
        save(&root, &state).await;
        let error = action(&root, "reject", "requirements", Some("Update the evidence"))
            .await
            .unwrap_err();
        assert!(
            error
                .to_string()
                .contains(if counter == "revision" { "revision" } else { "attempt" })
        );
        assert_eq!(load(&root).await, state);
    }
}
