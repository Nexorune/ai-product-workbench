"""Versioned stage submissions shared with the authenticated human review API.

This helper deliberately has no approve/reject command. It checks workflow state,
not arbitrary filesystem writes performed by an agent's other tools.
"""
import copy
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path


STAGES = ("requirements", "technical", "backend", "frontend", "deployment", "closeout")
CHECKS = ("scope", "tests", "model", "quality", "secrets", "persistence", "responsive", "readme", "state", "evidence")
DOCUMENTS = {
    "requirements": ("prd", "prd_checklist"),
    "technical": ("prd", "technical", "acceptance", "plan"),
    "backend": ("backend_plan", "interfaces"),
    "frontend": ("frontend_adaptation", "frontend_plan"),
    "deployment": ("deployment_plan",),
    "closeout": ("readme", "closeout"),
}


class WorkflowError(ValueError):
    pass


def now():
    return datetime.now(timezone.utc).isoformat()


def initial(version):
    return {"schema": 1, "version": version, "revision": 1, "current_stage": "requirements",
            "stages": {stage: {"status": "pending", "attempt": 1, "documents": {}} for stage in STAGES}}


def _bytes(root, relative, limit):
    if not isinstance(relative, str) or not relative.strip() or Path(relative).is_absolute():
        raise WorkflowError("Artifact must be inside the project")
    try:
        path = (root / relative).resolve()
        valid = path.is_relative_to(root) and path.is_file()
    except (ValueError, RuntimeError) as error:
        raise WorkflowError("Invalid artifact path") from error
    if not valid:
        raise WorkflowError("Artifact must be a file inside the project")
    size = path.stat().st_size
    if size == 0 or size > limit:
        raise WorkflowError("Artifact is empty or exceeds its size limit")
    data = path.read_bytes()
    if len(data) > limit:
        raise WorkflowError("Artifact exceeds its size limit")
    return data


def document(root, relative):
    data = _bytes(root, relative, 1_000_000)
    try:
        content = data.decode("utf-8")
    except UnicodeDecodeError as error:
        raise WorkflowError("Document must contain UTF-8 text") from error
    if not content.strip():
        raise WorkflowError("Document is empty")
    return {"path": str((root / relative).resolve().relative_to(root)), "sha256": hashlib.sha256(data).hexdigest(), "content": content}


def _current(root, snapshot, image=False):
    if not isinstance(snapshot, dict):
        raise WorkflowError("Missing artifact snapshot")
    data = _bytes(root, snapshot.get("path"), 10_000_000 if image else 1_000_000)
    if hashlib.sha256(data).hexdigest() != snapshot.get("sha256"):
        raise WorkflowError("Artifact changed; reopen the affected stage and resubmit")
    if image:
        png = len(data) >= 24 and data.startswith(b"\x89PNG\r\n\x1a\n") and data[12:16] == b"IHDR"
        jpeg = len(data) >= 4 and data.startswith(b"\xff\xd8\xff") and data.endswith(b"\xff\xd9")
        webp = len(data) >= 12 and data.startswith(b"RIFF") and data[8:12] == b"WEBP"
        if not (png or jpeg or webp):
            raise WorkflowError("Screenshot must be a PNG, JPEG or WebP image")
    else:
        try:
            content = data.decode("utf-8")
        except UnicodeDecodeError as error:
            raise WorkflowError("Document must contain UTF-8 text") from error
        if not content.strip() or content != snapshot.get("content"):
            raise WorkflowError("Document snapshot changed or is invalid")


def _allows_na(stage, key):
    if stage in ("requirements", "technical"):
        return key not in ("scope", "state")
    if stage == "backend":
        return key in ("quality", "responsive")
    if stage == "closeout":
        return key not in ("scope", "secrets", "state")
    return False


def _checklist(stage, bundle):
    checks = bundle.get("checklist")
    if not isinstance(checks, list) or len(checks) != len(CHECKS):
        raise WorkflowError("The stage checklist must contain all ten checks")
    seen = set()
    for item in checks:
        key = item.get("id") if isinstance(item, dict) else None
        if key not in CHECKS or key in seen:
            raise WorkflowError("Invalid or duplicate checklist item")
        seen.add(key)
        result = item.get("result")
        if result == "yes":
            continue
        reason = item.get("reason", "")
        if result == "na" and _allows_na(stage, key) and isinstance(reason, str) and 0 < len(reason.strip()) and len(reason.encode()) <= 2000:
            continue
        raise WorkflowError("Unresolved checklist items prevent stage approval")


def stage_current(root, state, stage):
    entry = state["workflow"]["stages"][stage]
    docs, bundle = entry.get("documents"), entry.get("bundle")
    if not isinstance(docs, dict) or len(docs) > 16 or not all(key in docs for key in DOCUMENTS[stage]):
        raise WorkflowError("Required stage documents are missing")
    for snapshot in docs.values():
        _current(root, snapshot)
    if not isinstance(bundle, dict):
        raise WorkflowError("Submit the stage checklist")
    _checklist(stage, bundle)
    if stage == "technical":
        spec = state.get("spec") or {}
        if not isinstance(spec, dict):
            raise WorkflowError("Invalid specification documents")
        if any(not spec.get(key) or spec[key] != docs[key] for key in DOCUMENTS[stage]):
            raise WorkflowError("Technical review must match all four registered specification documents")
    code_stage = stage in ("backend", "frontend", "deployment")
    if code_stage or bundle.get("screenshot") is not None:
        _current(root, bundle.get("screenshot"), image=True)
    if code_stage or bundle.get("instructions") is not None:
        _current(root, bundle.get("instructions"))
    if code_stage:
        evidence = state.get("evidence", [])
        if not isinstance(evidence, list):
            raise WorkflowError("Record stage validation results")
        for kind in ("test", "preview", "model"):
            latest = next((item for item in reversed(evidence)
                           if isinstance(item, dict) and _positive(item.get("version")) and _positive(item.get("attempt"))
                           and item.get("version") == state["version"] and item.get("stage") == stage
                           and item.get("attempt") == entry["attempt"] and item.get("kind") == kind), None)
            if latest is None or latest.get("status") != "passed" or not _text(latest.get("detail")) or not _text(latest.get("at")):
                raise WorkflowError("Stage test, preview and real-model results must all pass for this attempt")


def _text(value):
    return isinstance(value, str) and bool(value.strip())


def _positive(value):
    return type(value) is int and 0 < value <= 9223372036854775807


def increment(value):
    if not _positive(value) or value == 9223372036854775807:
        raise WorkflowError("Workflow counter limit reached")
    return value + 1


def check(root, state):
    wf = state.get("workflow")
    if not isinstance(wf, dict):
        raise WorkflowError("Open project progress and enable the staged workflow first")
    if type(wf.get("schema")) is not int or wf["schema"] != 1 or not _positive(state.get("version")) or not _positive(wf.get("version")) or wf["version"] != state["version"] or not _positive(wf.get("revision")):
        raise WorkflowError("Workflow version changed; review the current requirements again")
    current = wf.get("current_stage")
    if current not in (*STAGES, "completed"):
        raise WorkflowError("Invalid workflow stage")
    index = len(STAGES) if current == "completed" else STAGES.index(current)
    stages = wf.get("stages")
    if not isinstance(stages, dict) or set(stages) != set(STAGES):
        raise WorkflowError("Workflow must contain all six stages")
    for n, stage in enumerate(STAGES):
        entry = stages[stage]
        if not isinstance(entry, dict) or not _positive(entry.get("attempt")):
            raise WorkflowError("Invalid stage attempt")
        status = entry.get("status")
        if n < index:
            if status != "approved" or not _text(entry.get("approved_by")) or not _text(entry.get("approved_at")):
                raise WorkflowError("Previous stages require explicit human approval")
        elif n == index:
            if status not in ("pending", "working", "review"):
                raise WorkflowError("Invalid current-stage status")
        elif status != "pending":
            raise WorkflowError("A later stage cannot start before the current stage is approved")
        if n < index or status == "review":
            stage_current(root, state, stage)
    if index > 1:
        spec = state.get("spec")
        if not isinstance(spec, dict):
            raise WorkflowError("Invalid specification documents")
        for key in DOCUMENTS["technical"]:
            _current(root, spec.get(key))
        if not _positive(state.get("confirmed_version")) or state["confirmed_version"] != state["version"]:
            raise WorkflowError("The current technical specification requires human confirmation")
    return wf


def decorate(root, state):
    if state.get("workflow") is not None:
        try:
            check(root, state)
            state["workflow_current"], state["workflow_issues"] = True, []
        except (WorkflowError, OSError) as error:
            state["workflow_current"], state["workflow_issues"] = False, [str(error)]
    return state


def development_ready(root, state):
    wf = check(root, state)
    stage = wf["current_stage"]
    if stage not in ("backend", "frontend", "deployment", "closeout"):
        raise WorkflowError("Complete requirements and technical review before starting development")
    if wf["stages"][stage]["status"] not in ("pending", "working"):
        raise WorkflowError("The stage is awaiting your review; approve or return it in project progress")
    if stage == "deployment" and wf["stages"][stage]["status"] != "working":
        raise WorkflowError("Start deployment explicitly in project progress before issuing deployment tasks")
    return wf


def reset_for_change(root, state, previous, preserve_requirements=False):
    if not isinstance(previous, dict):
        return
    fresh = initial(state["version"])
    fresh["revision"] = increment(previous.get("revision"))
    old = previous.get("stages", {}).get("requirements", {})
    if preserve_requirements and old.get("status") == "approved":
        saved = old.get("documents", {}).get("prd")
        if saved == (state.get("spec") or {}).get("prd"):
            try:
                probe = dict(state, workflow=dict(previous, stages=previous["stages"]))
                stage_current(root, probe, "requirements")
                fresh["stages"]["requirements"] = copy.deepcopy(old)
                fresh["current_stage"] = "technical"
            except (WorkflowError, OSError):
                pass
    state["workflow"] = fresh


def _input(root, value):
    if not isinstance(value, str):
        return value
    try:
        return json.loads(_bytes(root, value, 1_000_000).decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise WorkflowError("Workflow input must be valid UTF-8 JSON") from error


def execute(root, state, action, **args):
    if action == "enable":
        if state.get("workflow") is None:
            state["workflow"] = initial(state["version"])
            state["history"].append({"action": "workflow_enabled", "version": state["version"], "at": now()})
        else:
            check(root, state)
        return state
    wf = check(root, state)
    stage = args.get("stage") or wf["current_stage"]
    if stage not in STAGES or stage != wf["current_stage"]:
        raise WorkflowError("Only the current workflow stage can be changed")
    entry = wf["stages"][stage]
    if action == "check":
        if entry["status"] == "review":
            raise WorkflowError("The stage is awaiting your review; approve or return it in project progress")
        return {"ready": True, "version": state["version"], "stage": stage,
                "attempt": entry["attempt"], "revision": wf["revision"]}
    if action == "start":
        if entry["status"] not in ("pending", "working"):
            raise WorkflowError("Only the current pending stage can start")
        if stage == "deployment" and entry["status"] != "working":
            raise WorkflowError("Start deployment explicitly in project progress before issuing deployment tasks")
        if entry["status"] == "working":
            return state
        entry["status"], entry["started_at"] = "working", now()
    elif action == "submit":
        if entry["status"] != "working":
            raise WorkflowError("Start the current stage before submitting it")
        paths = _input(root, args.get("documents"))
        if not isinstance(paths, dict) or not 0 < len(paths) <= 16:
            raise WorkflowError("Submit a document-key to project-file-path JSON object")
        docs = {key: document(root, value) for key, value in paths.items()}
        bundle = {"checklist": _input(root, args.get("checklist"))}
        if args.get("screenshot"):
            data = _bytes(root, args["screenshot"], 10_000_000)
            bundle["screenshot"] = {"path": str((root / args["screenshot"]).resolve().relative_to(root)), "sha256": hashlib.sha256(data).hexdigest()}
        if args.get("instructions"):
            bundle["instructions"] = document(root, args["instructions"])
        entry["documents"], entry["bundle"] = docs, bundle
        stage_current(root, state, stage)
        entry["status"], entry["submitted_at"] = "review", now()
    else:
        raise WorkflowError("Unknown workflow command; approvals require the human review interface")
    wf["revision"] = increment(wf["revision"])
    state["history"].append({"action": "workflow_" + action, "stage": stage,
                             "version": state["version"], "at": now()})
    return state
