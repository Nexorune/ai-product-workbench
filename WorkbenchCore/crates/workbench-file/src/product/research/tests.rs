use super::*;
use serde_json::json;
use std::process::Stdio;
use tokio::io::{AsyncBufReadExt, BufReader};

fn reference() -> ResearchReference {
    serde_json::from_value(json!({"id":"","kind":"source","name":"Sample","target":"/source","question":"Trace save","status":"pending","summary":"","findings":[]})).unwrap()
}

fn helper_path() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../workbench-app/assets/builtin-skills/product-research/scripts/research_state.py")
}

async fn python_save(workspace: &str, reference: &ResearchReference) -> std::process::Output {
    let input = Path::new(workspace).join("helper-input.json");
    fs::write(&input, serde_json::to_vec(reference).unwrap()).unwrap();
    let mut command = workbench_runtime::Builder::clean_cli("python3");
    command
        .arg("-B")
        .arg(helper_path())
        .args(["--workspace", workspace, "save", "--input"])
        .arg(input);
    tokio::time::timeout(std::time::Duration::from_secs(15), command.output())
        .await
        .expect("Python save timed out")
        .unwrap()
}

async fn wait_until_locked(child: &mut tokio::process::Child) {
    let stdout = child.stdout.take().unwrap();
    let mut lines = BufReader::new(stdout).lines();
    tokio::time::timeout(std::time::Duration::from_secs(15), async {
        while let Some(line) = lines.next_line().await.unwrap() {
            if line.ends_with("research-lock-held") {
                return;
            }
        }
        panic!("Child exited before acquiring the research lock");
    })
    .await
    .expect("Child did not acquire the research lock");
}

#[test]
fn creates_updates_and_validates_without_touching_product_confirmation() {
    let dir = tempfile::tempdir().unwrap();
    let workspace = dir.path().to_str().unwrap();
    assert!(status(workspace).unwrap().references.is_empty());
    assert!(!dir.path().join("research").exists());
    let mut r = save(workspace, reference()).unwrap().references.remove(0);
    assert!(safe_id(&r.id));
    let created = r.created_at.clone();
    r.summary = "Updated".into();
    r.created_at = Some("forged".into());
    let state = save(workspace, r).unwrap();
    assert_eq!(state.references[0].summary, "Updated");
    assert_eq!(state.references[0].created_at, created);
    assert_eq!(status(workspace).unwrap().references[0].summary, "Updated");
    assert!(!dir.path().join(".product-manager").exists());
    let mut r = reference();
    r.kind = "executable".into();
    assert_eq!(save(workspace, r).unwrap_err().to_string(), "Invalid research kind");
    let mut r = reference();
    r.id = "missing".into();
    assert_eq!(
        save(workspace, r).unwrap_err().to_string(),
        "Research reference not found"
    );
    let mut r = reference();
    r.name = "x".repeat(301);
    assert_eq!(
        save(workspace, r).unwrap_err().to_string(),
        "Invalid or oversized research text"
    );
    let mut r = reference();
    r.report_path = Some("../../escape".into());
    assert_eq!(
        save(workspace, r).unwrap_err().to_string(),
        "Invalid research report path"
    );
}

#[cfg(unix)]
#[test]
fn refuses_directory_file_and_lock_symlinks() {
    let dir = tempfile::tempdir().unwrap();
    let outside = tempfile::tempdir().unwrap();
    let workspace = dir.path().to_str().unwrap();
    std::os::unix::fs::symlink(outside.path(), dir.path().join("research")).unwrap();
    assert_eq!(
        save(workspace, reference()).unwrap_err().to_string(),
        "Research store must not be a symlink"
    );
    fs::remove_file(dir.path().join("research")).unwrap();
    fs::create_dir(dir.path().join("research")).unwrap();
    for name in ["references.json", ".references-lock"] {
        let link = dir.path().join("research").join(name);
        std::os::unix::fs::symlink(outside.path().join("untouched"), &link).unwrap();
        assert_eq!(
            status(workspace).unwrap_err().to_string(),
            "Research store must not be a symlink"
        );
        fs::remove_file(link).unwrap();
    }
    assert!(!outside.path().join("untouched").exists());
}

#[tokio::test]
async fn shared_python_helper_preserves_selection_and_generates_report() {
    let dir = tempfile::tempdir().unwrap();
    let workspace = dir.path().to_str().unwrap();
    let mut r = reference();
    r.findings = serde_json::from_value(json!([{"id":"save-flow","title":"Save","detail":"Observed code","confidence":"observed","evidence":["src/save.rs:12"],"selection":"adopted"}])).unwrap();
    let mut r = save(workspace, r).unwrap().references.remove(0);
    r.findings[0].selection = "none".into();
    r.status = "partial".into();
    r.summary = "Read source; runtime unknown".into();
    let output = python_save(workspace, &r).await;
    assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr));
    let saved = status(workspace).unwrap().references.remove(0);
    assert_eq!(saved.findings[0].selection, "adopted");
    assert_eq!(saved.status, "partial");
    let report = fs::read_to_string(dir.path().join(saved.report_path.as_ref().unwrap())).unwrap();
    assert!(report.contains("src/save.rs:12"));
    assert!(report.contains("runtime unknown"));
    assert!(report.contains("Selection at report generation: adopted"));
    let mut edit = saved.clone();
    edit.findings[0].selection = "deferred".into();
    let roundtrip = save(workspace, edit).unwrap();
    assert_eq!(roundtrip.references[0].report_path, saved.report_path);
}

#[test]
fn rejects_bad_evidence_busy_store_and_corrupt_json() {
    let dir = tempfile::tempdir().unwrap();
    let workspace = dir.path().to_str().unwrap();
    let mut r = reference();
    r.findings = serde_json::from_value(
        json!([{"id":"x","title":"Claim","detail":"","confidence":"observed","evidence":[],"selection":"none"}]),
    )
    .unwrap();
    assert_eq!(
        save(workspace, r).unwrap_err().to_string(),
        "Observed findings require evidence"
    );
    save(workspace, reference()).unwrap();
    let store = dir.path().join("research");
    let guard = lock(&store).unwrap();
    assert_eq!(
        save(workspace, reference()).unwrap_err().to_string(),
        "Research store busy"
    );
    drop(guard);
    fs::write(store.join("references.json"), "broken JSON").unwrap();
    assert_eq!(
        status(workspace).unwrap_err().to_string(),
        "Invalid research store JSON"
    );
}

#[test]
fn preserves_legacy_lock_directory_and_explains_manual_recovery() {
    let dir = tempfile::tempdir().unwrap();
    let store = dir.path().join("research");
    fs::create_dir(&store).unwrap();
    fs::create_dir(store.join(".references-lock")).unwrap();
    assert_eq!(
        save(dir.path().to_str().unwrap(), reference()).unwrap_err().to_string(),
        "Legacy research lock directory exists; stop all old writers and verify it is unused before removing it"
    );
    assert!(store.join(".references-lock").is_dir());
    assert!(!store.join("references.json").exists());
}

#[tokio::test]
async fn stale_analysis_preserves_cleared_selection_and_removed_selected_findings() {
    let dir = tempfile::tempdir().unwrap();
    let workspace = dir.path().to_str().unwrap();
    let mut initial = reference();
    initial.findings = serde_json::from_value(json!([{"id":"save","title":"Save","detail":"Observed code","confidence":"observed","evidence":["src/save.rs:12"],"selection":"adopted"}])).unwrap();
    let mut analysis = save(workspace, initial).unwrap().references.remove(0);
    let mut user_edit = analysis.clone();
    user_edit.findings[0].selection = "none".into();
    let mut retained = user_edit.findings[0].clone();
    retained.id = "retained".into();
    retained.selection = "candidate".into();
    user_edit.findings.push(retained);
    save(workspace, user_edit).unwrap();
    analysis.summary = "New actual analysis".into();
    let output = python_save(workspace, &analysis).await;
    assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr));
    let current = status(workspace).unwrap().references.remove(0);
    assert_eq!(current.summary, "New actual analysis");
    assert_eq!(current.findings[0].selection, "none");
    assert_eq!(current.findings[1].id, "retained");
    assert_eq!(current.findings[1].selection, "candidate");
}

#[tokio::test]
async fn cross_runtime_locks_exclude_and_recover_after_process_exit() {
    // The child runs this same test to exercise the actual Rust lock acquisition.
    if let Some(workspace) = std::env::var_os("AIONUI_RESEARCH_LOCK_TEST_WORKSPACE") {
        let _guard = lock(&PathBuf::from(workspace).join("research")).unwrap();
        println!("research-lock-held");
        std::io::stdout().flush().unwrap();
        std::io::stdin().read_line(&mut String::new()).unwrap();
        return;
    }
    let dir = tempfile::tempdir().unwrap();
    let workspace = dir.path().to_str().unwrap();
    save(workspace, reference()).unwrap();
    // An existing unlocked file is reusable, rather than evidence of contention.
    assert!(dir.path().join("research/.references-lock").is_file());
    save(workspace, reference()).unwrap();

    let python = r#"
import importlib.util, sys
from pathlib import Path
spec = importlib.util.spec_from_file_location('research', sys.argv[1])
helper = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helper)
with helper.lock(Path(sys.argv[2]) / 'research'):
    print('research-lock-held', flush=True)
    sys.stdin.read()
"#;
    let mut command = workbench_runtime::Builder::clean_cli("python3");
    command
        .args(["-B", "-c", python])
        .arg(helper_path())
        .arg(workspace)
        .stdin(Stdio::piped());
    let mut child = command.spawn().unwrap();
    wait_until_locked(&mut child).await;
    assert_eq!(
        save(workspace, reference()).unwrap_err().to_string(),
        "Research store busy"
    );
    child.kill().await.unwrap();
    assert!(child.try_wait().unwrap().is_some());
    save(workspace, reference()).unwrap();
    assert!(python_save(workspace, &reference()).await.status.success());

    let mut command = workbench_runtime::Builder::clean_cli(std::env::current_exe().unwrap());
    command
        .args([
            "--exact",
            "product::research::tests::cross_runtime_locks_exclude_and_recover_after_process_exit",
            "--nocapture",
        ])
        .env("AIONUI_RESEARCH_LOCK_TEST_WORKSPACE", workspace)
        .stdin(Stdio::piped());
    let mut child = command.spawn().unwrap();
    wait_until_locked(&mut child).await;
    let output = python_save(workspace, &reference()).await;
    assert!(!output.status.success());
    assert!(String::from_utf8_lossy(&output.stderr).contains("Research is being updated; retry shortly"));
    child.kill().await.unwrap();
    assert!(child.try_wait().unwrap().is_some());
    assert!(python_save(workspace, &reference()).await.status.success());
    save(workspace, reference()).unwrap();
    assert!(dir.path().join("research/.references-lock").is_file());
}

#[cfg(unix)]
#[tokio::test]
async fn fifo_lock_is_rejected_without_blocking() {
    if let Some(workspace) = std::env::var_os("AIONUI_RESEARCH_FIFO_TEST_WORKSPACE") {
        assert_eq!(
            save(Path::new(&workspace).to_str().unwrap(), reference())
                .unwrap_err()
                .to_string(),
            "Research lock must be a regular file"
        );
        return;
    }
    let dir = tempfile::tempdir().unwrap();
    let workspace = dir.path().to_str().unwrap();
    let store = dir.path().join("research");
    fs::create_dir(&store).unwrap();
    let mut command = workbench_runtime::Builder::clean_cli("python3");
    command
        .args(["-B", "-c", "import os,sys; os.mkfifo(sys.argv[1])"])
        .arg(store.join(".references-lock"));
    assert!(command.output().await.unwrap().status.success());
    let mut command = workbench_runtime::Builder::clean_cli(std::env::current_exe().unwrap());
    command
        .args([
            "--exact",
            "product::research::tests::fifo_lock_is_rejected_without_blocking",
        ])
        .env("AIONUI_RESEARCH_FIFO_TEST_WORKSPACE", workspace);
    let output = tokio::time::timeout(std::time::Duration::from_secs(5), command.output())
        .await
        .expect("FIFO lock validation blocked")
        .unwrap();
    assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stdout));
}

#[test]
fn stale_selection_does_not_overwrite_new_analysis() {
    let dir = tempfile::tempdir().unwrap();
    let workspace = dir.path().to_str().unwrap();
    let original = save(workspace, reference()).unwrap().references.remove(0);
    let mut analysis = original.clone();
    analysis.status = "partial".into();
    analysis.summary = "New actual research".into();
    analysis.findings = serde_json::from_value(json!([{ "id":"new","title":"New finding","detail":"Observed source", "confidence":"observed","evidence":["source:20"],"selection":"none"}])).unwrap();
    save(workspace, analysis).unwrap();
    let error = save(workspace, original).unwrap_err();
    assert_eq!(error.to_string(), "Research changed; refresh before saving");
    let stored = status(workspace).unwrap().references.remove(0);
    assert_eq!(stored.summary, "New actual research");
    assert_eq!(stored.findings[0].id, "new");
}
