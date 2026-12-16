use super::*;
use crate::{ProductDevelopmentGuard, ProductDevelopmentPermit};
use axum::{Extension, body::Body, http::Request};
use tower::ServiceExt;

struct SequenceGuard {
    calls: AtomicUsize,
    allow_calls: usize,
    workspaces: Mutex<Vec<String>>,
}

impl SequenceGuard {
    fn new(allow_calls: usize) -> Self {
        Self {
            calls: AtomicUsize::new(0),
            allow_calls,
            workspaces: Mutex::new(vec![]),
        }
    }
}

#[async_trait::async_trait]
impl ProductDevelopmentGuard for SequenceGuard {
    async fn validate(&self, workspace: &str) -> Result<ProductDevelopmentPermit, String> {
        self.workspaces.lock().unwrap().push(workspace.to_owned());
        if self.calls.fetch_add(1, Ordering::SeqCst) < self.allow_calls {
            Ok(permit("backend", 1, 1))
        } else {
            Err("The current stage is waiting for human acceptance.".into())
        }
    }
}

async fn role_conversation(repo: &Arc<MockRepo>, role: &str) -> ConversationRow {
    let mut row = insert_conversation_with_type(repo, "user_1", AgentType::Acp).await;
    let mut extra: serde_json::Value = serde_json::from_str(&row.extra).unwrap();
    extra["assistant_id"] = json!(role);
    extra["workspace"] = json!(ensure_test_workspace_path());
    row.extra = extra.to_string();
    repo.update(
        "user_1",
        &row.id,
        &ConversationRowUpdate {
            extra: Some(row.extra.clone()),
            ..Default::default()
        },
    )
    .await
    .unwrap();
    row
}

fn request_user() -> workbench_auth::CurrentUser {
    workbench_auth::CurrentUser {
        id: "user_1".into(),
        ..workbench_auth::CurrentUser::local_default()
    }
}

async fn post_message(
    service: &ConversationService,
    manager: &Arc<dyn IWorkerTaskManager>,
    id: &str,
) -> axum::response::Response {
    crate::conversation_routes(crate::ConversationRouterState {
        service: service.clone(),
        task_manager: manager.clone(),
        active_leases: Arc::new(workbench_ai_agent::ActiveLeaseRegistry::default()),
    })
    .layer(Extension(request_user()))
    .oneshot(
        Request::post(format!("/api/conversations/{id}/messages"))
            .header("content-type", "application/json")
            .body(Body::from(r#"{"content":"Implement the next product task"}"#))
            .unwrap(),
    )
    .await
    .unwrap()
}

async fn wait_idle(service: &ConversationService, id: &str) {
    tokio::time::timeout(Duration::from_secs(3), async {
        while service.runtime_state().active_turn_id_for(id).is_some() {
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
    })
    .await
    .unwrap();
}

#[tokio::test]
async fn product_workflow_http_rejects_before_message_persistence_or_task_build() {
    let (service, _, repo, manager) = make_service();
    let row = role_conversation(&repo, "product-developer").await;
    service.with_product_development_guard(Arc::new(SequenceGuard::new(0)));
    let response = post_message(&service, &manager, &row.id).await;
    assert_eq!(response.status(), axum::http::StatusCode::BAD_REQUEST);
    let body = axum::body::to_bytes(response.into_body(), 65536).await.unwrap();
    assert!(
        String::from_utf8(body.to_vec())
            .unwrap()
            .contains("waiting for human acceptance")
    );
    assert!(repo.messages.lock().unwrap().is_empty());
    assert_eq!(manager.active_count(), 0);
}

#[tokio::test]
async fn product_workflow_missing_composition_validator_fails_closed() {
    let (service, _, repo, manager) = make_service();
    let row = role_conversation(&repo, "builtin-product-developer").await;
    let error = service
        .send_message("user_1", &row.id, make_send_req(), &manager)
        .await
        .unwrap_err();
    assert!(error.to_string().contains("workflow validation is unavailable"));
    assert_eq!(manager.active_count(), 0);
}

#[tokio::test]
async fn product_workflow_planner_and_ordinary_chat_do_not_consult_developer_guard() {
    let (service, _, repo, manager) = make_service();
    let guard = Arc::new(SequenceGuard::new(0));
    service.with_product_development_guard(guard.clone());
    for role in ["product-manager", "product-analyst", "ordinary-chat"] {
        let row = role_conversation(&repo, role).await;
        assert_eq!(
            post_message(&service, &manager, &row.id).await.status(),
            axum::http::StatusCode::ACCEPTED
        );
        wait_idle(&service, &row.id).await;
    }
    assert_eq!(guard.calls.load(Ordering::SeqCst), 0);
}

#[tokio::test]
async fn product_workflow_internal_turn_rejects_before_callbacks_or_persistence() {
    let (service, _, repo, manager) = make_service();
    let row = role_conversation(&repo, "product-developer").await;
    service.with_product_development_guard(Arc::new(SequenceGuard::new(0)));
    let error = service
        .run_agent_turn(ConversationAgentTurnRequest {
            user_id: "user_1".into(),
            conversation_id: row.id,
            content: "Run scheduled development".into(),
            files: vec![],
            inject_skills: vec![],
            required_runtime_mode: None,
            persist_user_message: true,
            user_message_hidden: false,
            on_started: Some(Arc::new(|_| Box::pin(async { panic!("Blocked task must not start") }))),
        })
        .await
        .unwrap_err();
    assert!(error.to_string().contains("waiting for human acceptance"));
    assert!(repo.messages.lock().unwrap().is_empty());
    assert_eq!(manager.active_count(), 0);
}

#[tokio::test]
async fn product_workflow_runtime_warmup_and_ensure_do_not_build_blocked_developer() {
    let (service, _, repo, manager) = make_service();
    let row = role_conversation(&repo, "product-developer").await;
    service.with_product_development_guard(Arc::new(SequenceGuard::new(0)));
    assert!(
        service
            .warmup("user_1", &row.id, &manager)
            .await
            .unwrap_err()
            .to_string()
            .contains("acceptance")
    );
    assert!(
        service
            .ensure_runtime("user_1", &row.id, &manager)
            .await
            .unwrap_err()
            .to_string()
            .contains("acceptance")
    );
    assert_eq!(manager.active_count(), 0);
}

#[tokio::test]
async fn product_workflow_rechecks_after_scheduling_before_any_task_build() {
    let (service, _, repo, manager) = make_service();
    let row = role_conversation(&repo, "product-developer").await;
    let guard = Arc::new(SequenceGuard::new(1));
    service.with_product_development_guard(guard.clone());
    service
        .send_message("user_1", &row.id, make_send_req(), &manager)
        .await
        .unwrap();
    wait_idle(&service, &row.id).await;
    assert_eq!(guard.calls.load(Ordering::SeqCst), 2);
    assert_eq!(manager.active_count(), 0);
    assert!(repo.messages.lock().unwrap().iter().any(|m| m.r#type == "tips"));
}

#[tokio::test]
async fn product_workflow_uses_actual_stored_workspace() {
    let (service, _, repo, manager) = make_service();
    let row = role_conversation(&repo, "product-developer").await;
    let guard = Arc::new(SequenceGuard::new(usize::MAX));
    service.with_product_development_guard(guard.clone());
    service
        .send_message("user_1", &row.id, make_send_req(), &manager)
        .await
        .unwrap();
    wait_idle(&service, &row.id).await;
    assert_eq!(guard.workspaces.lock().unwrap()[0], ensure_test_workspace_path());
    assert!(guard.calls.load(Ordering::SeqCst) >= 3);
}

fn snapshot(conversation_id: &str, assistant_id: &str) -> ConversationAssistantSnapshotRow {
    ConversationAssistantSnapshotRow {
        conversation_id: conversation_id.into(),
        assistant_definition_id: "definition".into(),
        assistant_id: assistant_id.into(),
        assistant_source: "builtin".into(),
        agent_id: "agent-1".into(),
        rules_content: String::new(),
        default_model_mode: "auto".into(),
        resolved_model_id: None,
        default_permission_mode: "auto".into(),
        resolved_permission_value: None,
        default_thought_level_mode: "auto".into(),
        resolved_thought_level_value: None,
        default_skills_mode: "auto".into(),
        resolved_skill_ids: "[]".into(),
        resolved_disabled_builtin_skill_ids: "[]".into(),
        default_mcps_mode: "auto".into(),
        resolved_mcp_ids: "[]".into(),
        created_at: 1,
        updated_at: 1,
    }
}

#[tokio::test]
async fn product_workflow_persisted_developer_identity_cannot_be_removed_by_legacy_extra() {
    let (service, _, repo, manager) = make_service();
    let row = role_conversation(&repo, "ordinary-chat").await;
    repo.assistant_snapshots
        .lock()
        .unwrap()
        .push(snapshot(&row.id, "product-developer"));
    service.with_product_development_guard(Arc::new(SequenceGuard::new(0)));
    let error = service
        .send_message("user_1", &row.id, make_send_req(), &manager)
        .await
        .unwrap_err();
    assert!(error.to_string().contains("waiting for human acceptance"));
    assert_eq!(manager.active_count(), 0);
}

#[tokio::test]
async fn product_workflow_persisted_planner_identity_ignores_stale_developer_hint() {
    let (service, _, repo, _) = make_service();
    let row = role_conversation(&repo, "product-developer").await;
    repo.assistant_snapshots
        .lock()
        .unwrap()
        .push(snapshot(&row.id, "product-manager"));
    let guard = Arc::new(SequenceGuard::new(0));
    service.with_product_development_guard(guard.clone());
    service.validate_product_development_row(&row).await.unwrap();
    assert_eq!(guard.calls.load(Ordering::SeqCst), 0);
}

#[tokio::test]
async fn product_workflow_rechecks_after_agent_build_before_sending_prompt() {
    let repo = Arc::new(MockRepo::new());
    let row = role_conversation(&repo, "product-developer").await;
    let agent = Arc::new(ScriptedAgent::new(&row.id, vec![]));
    let manager = Arc::new(RebuildingScriptedTaskManager::new(vec![AgentInstance::Mock(
        agent.clone(),
    )]));
    let service = ConversationService::new(
        std::env::temp_dir(),
        Arc::new(MockBroadcaster::new()),
        Arc::new(FixedSkillResolver { names: vec![] }),
        manager.clone(),
        repo,
        Arc::new(StubAgentMetadataRepo),
        Arc::new(StubAcpSessionRepo::default()),
    );
    let guard = Arc::new(SequenceGuard::new(2));
    service.with_product_development_guard(guard.clone());
    let outcome = service
        .run_agent_turn(ConversationAgentTurnRequest {
            user_id: "user_1".into(),
            conversation_id: row.id,
            content: "Develop the current stage".into(),
            files: vec![],
            inject_skills: vec![],
            required_runtime_mode: None,
            persist_user_message: false,
            user_message_hidden: false,
            on_started: None,
        })
        .await
        .unwrap();
    assert_eq!(outcome.status, ConversationAgentTurnStatus::Failed);
    assert_eq!(manager.build_count(), 1);
    assert!(agent.sent_contents().is_empty());
    assert_eq!(guard.calls.load(Ordering::SeqCst), 3);
}

fn permit(stage: &str, version: i64, attempt: i64) -> ProductDevelopmentPermit {
    ProductDevelopmentPermit {
        stage: stage.into(),
        version,
        attempt,
        workspace: String::new(),
    }
}

struct ChangingPermitGuard {
    calls: AtomicUsize,
    change_after: usize,
    changed: ProductDevelopmentPermit,
}

#[async_trait::async_trait]
impl ProductDevelopmentGuard for ChangingPermitGuard {
    async fn validate(&self, _: &str) -> Result<ProductDevelopmentPermit, String> {
        if self.calls.fetch_add(1, Ordering::SeqCst) < self.change_after {
            Ok(permit("backend", 1, 1))
        } else {
            Ok(self.changed.clone())
        }
    }
}

#[tokio::test]
async fn product_workflow_queued_task_cannot_follow_another_valid_stage_version_or_attempt() {
    for changed in [
        permit("frontend", 1, 1),
        permit("backend", 2, 1),
        permit("backend", 1, 2),
    ] {
        let (service, _, repo, manager) = make_service();
        let row = role_conversation(&repo, "product-developer").await;
        service.with_product_development_guard(Arc::new(ChangingPermitGuard {
            calls: AtomicUsize::new(0),
            change_after: 1,
            changed,
        }));
        let outcome = service
            .run_agent_turn(ConversationAgentTurnRequest {
                user_id: "user_1".into(),
                conversation_id: row.id,
                content: "Develop the admitted stage".into(),
                files: vec![],
                inject_skills: vec![],
                required_runtime_mode: None,
                persist_user_message: false,
                user_message_hidden: false,
                on_started: None,
            })
            .await
            .unwrap();
        assert_eq!(outcome.status, ConversationAgentTurnStatus::Failed);
        assert!(
            outcome
                .error_message
                .unwrap()
                .contains("changed while this task was queued")
        );
        assert_eq!(manager.active_count(), 0);
    }
}

#[tokio::test]
async fn product_workflow_ticket_rechecked_after_build_before_sending_to_another_valid_phase() {
    let repo = Arc::new(MockRepo::new());
    let row = role_conversation(&repo, "product-developer").await;
    let agent = Arc::new(ScriptedAgent::new(&row.id, vec![]));
    let manager = Arc::new(RebuildingScriptedTaskManager::new(vec![AgentInstance::Mock(
        agent.clone(),
    )]));
    let service = ConversationService::new(
        std::env::temp_dir(),
        Arc::new(MockBroadcaster::new()),
        Arc::new(FixedSkillResolver { names: vec![] }),
        manager.clone(),
        repo,
        Arc::new(StubAgentMetadataRepo),
        Arc::new(StubAcpSessionRepo::default()),
    );
    service.with_product_development_guard(Arc::new(ChangingPermitGuard {
        calls: AtomicUsize::new(0),
        change_after: 2,
        changed: permit("frontend", 1, 1),
    }));
    let outcome = service
        .run_agent_turn(ConversationAgentTurnRequest {
            user_id: "user_1".into(),
            conversation_id: row.id,
            content: "Develop backend only".into(),
            files: vec![],
            inject_skills: vec![],
            required_runtime_mode: None,
            persist_user_message: false,
            user_message_hidden: false,
            on_started: None,
        })
        .await
        .unwrap();
    assert_eq!(outcome.status, ConversationAgentTurnStatus::Failed);
    assert_eq!(manager.build_count(), 1);
    assert!(agent.sent_contents().is_empty());
}

#[tokio::test]
async fn product_workflow_active_turn_cannot_be_steered_across_its_admitted_phase() {
    let (service, _, repo, _) = make_service();
    let row = role_conversation(&repo, "product-developer").await;
    service.with_product_development_guard(Arc::new(SequenceGuard::new(usize::MAX)));
    let _claim = service
        .runtime_state()
        .try_claim_turn(&row.id, "old-phase-turn")
        .unwrap();
    let agent = Arc::new(MidturnMockAgent::new(&row.id));
    let manager = Arc::new(MockTaskManager::new());
    manager.insert_agent(&row.id, AgentInstance::Mock(agent.clone()));
    let manager: Arc<dyn IWorkerTaskManager> = manager;
    let error = service
        .send_message("user_1", &row.id, make_send_req(), &manager)
        .await
        .unwrap_err();
    assert!(matches!(error, ConversationError::Busy { .. }));
    assert!(agent.delivered.lock().unwrap().is_empty());
    assert!(repo.messages.lock().unwrap().is_empty());
}

#[tokio::test]
async fn product_workflow_runtime_ensure_rechecks_ticket_after_async_build() {
    let repo = Arc::new(MockRepo::new());
    let row = role_conversation(&repo, "product-developer").await;
    let agent = Arc::new(ScriptedAgent::new(&row.id, vec![]));
    let manager = Arc::new(RebuildingScriptedTaskManager::new(vec![AgentInstance::Mock(
        agent.clone(),
    )]));
    let service = ConversationService::new(
        std::env::temp_dir(),
        Arc::new(MockBroadcaster::new()),
        Arc::new(FixedSkillResolver { names: vec![] }),
        manager.clone(),
        repo,
        Arc::new(StubAgentMetadataRepo),
        Arc::new(StubAcpSessionRepo::default()),
    );
    service.with_product_development_guard(Arc::new(ChangingPermitGuard {
        calls: AtomicUsize::new(0),
        change_after: 1,
        changed: permit("frontend", 1, 1),
    }));
    let manager_dyn: Arc<dyn IWorkerTaskManager> = manager.clone();
    let error = service
        .ensure_runtime("user_1", &row.id, &manager_dyn)
        .await
        .unwrap_err();
    assert!(error.to_string().contains("changed while this task was queued"));
    assert_eq!(manager.build_count(), 1);
    assert!(agent.sent_contents().is_empty());
}

#[tokio::test]
async fn product_workflow_queued_ticket_keeps_its_original_workspace() {
    let (service, _, repo, _) = make_service();
    let row = role_conversation(&repo, "product-developer").await;
    service.with_product_development_guard(Arc::new(SequenceGuard::new(usize::MAX)));
    let admitted = service.validate_product_development_row(&row).await.unwrap();
    let mut extra: serde_json::Value = serde_json::from_str(&row.extra).unwrap();
    extra["workspace"] = json!("/tmp/another-product-project");
    repo.update(
        "user_1",
        &row.id,
        &ConversationRowUpdate {
            extra: Some(extra.to_string()),
            ..Default::default()
        },
    )
    .await
    .unwrap();
    let error = service
        .validate_product_development_ticket("user_1", &row.id, &admitted)
        .await
        .unwrap_err();
    assert!(
        error
            .to_string()
            .contains("workspace, stage, version or acceptance attempt changed")
    );
}
