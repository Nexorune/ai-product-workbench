#!/usr/bin/env python3
"""Durable requirement versions and evidence for the product workspace."""
from __future__ import annotations

import argparse
import copy
import hashlib
import importlib.util
import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

_workflow_spec = importlib.util.spec_from_file_location("product_workflow", Path(__file__).with_name("workflow.py"))
workflow = importlib.util.module_from_spec(_workflow_spec)
_workflow_spec.loader.exec_module(workflow)


class ProjectError(ValueError):
    pass


def now():
    return datetime.now(timezone.utc).isoformat()


def document(root, relative):
    path = (root / relative).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        raise ProjectError("Document must be an existing file inside the workspace")
    content = path.read_bytes()
    if not content.strip():
        raise ProjectError("Specification document is empty")
    if len(content) > 1_000_000:
        raise ProjectError("Specification document exceeds 1 MB")
    try:
        text = content.decode("utf-8")
    except UnicodeDecodeError as error:
        raise ProjectError("Specification document must be UTF-8 text") from error
    return {"path": str(path.relative_to(root)), "sha256": hashlib.sha256(content).hexdigest(), "content": text}


@contextmanager
def database(root):
    directory = root / ".product-manager"
    if directory.is_symlink():
        raise ProjectError("Project state directory must not be a symlink")
    directory.mkdir(parents=True, exist_ok=True)
    file = directory / "state.sqlite3"
    if file.is_symlink():
        raise ProjectError("Project database must not be a symlink")
    db = sqlite3.connect(file, timeout=10)
    try:
        db.execute("CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY, payload TEXT NOT NULL)")
        db.execute("BEGIN IMMEDIATE")
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def require_version(state, version):
    if state["version"] != version:
        raise ProjectError("Version conflict; read status before continuing")


def check_spec(root, state, version):
    require_version(state, version)
    spec = state.get("spec")
    if not spec:
        raise ProjectError("No registered specification")
    for item in spec.values():
        if document(root, item["path"])["sha256"] != item["sha256"]:
            raise ProjectError("Specification changed; register and confirm a new version")


def _execute(root, command, **args):
    root = Path(root).resolve()
    if not root.is_dir():
        raise ProjectError("Workspace must be an existing directory")
    if command == "status" and not (root / ".product-manager/state.sqlite3").exists():
        return {"initialized": False}
    with database(root) as db:
        row = db.execute("SELECT payload FROM state WHERE id=1").fetchone()
        state = json.loads(row[0]) if row else None
        if command == "init":
            if state:
                return state
            if not args.get("title", "").strip() or not args.get("idea", "").strip():
                raise ProjectError("Title and idea are required")
            state = {"title": args["title"], "idea": args["idea"], "version": 1,
                     "confirmed_version": None, "spec": None, "decisions": {},
                     "history": [], "evidence": [], "created_at": now()}
        elif state is None:
            raise ProjectError("Initialize the project first")
        elif command == "status":
            result = dict(state)
            result["spec_current"] = False
            if state.get("spec"):
                try:
                    check_spec(root, state, state["version"])
                    result["spec_current"] = True
                except (ProjectError, OSError):
                    pass
            return workflow.decorate(root, result)
        elif command.startswith("workflow-"):
            if args.get("version") is not None:
                require_version(state, args["version"])
            state = workflow.execute(root, state, command.removeprefix("workflow-"), **args)
            if command == "workflow-check":
                return state
        elif command in ("decision", "spec"):
            previous_workflow = copy.deepcopy(state.get("workflow"))
            if command == "decision":
                if not all(args.get(k, "").strip() for k in ("key", "value", "source")):
                    raise ProjectError("Decision key, value and source are required")
                value = {"value": args["value"], "source": args["source"]}
                if state["decisions"].get(args["key"]) == value:
                    return state
            else:
                value = {"prd": document(root, args["prd"]),
                         "acceptance": document(root, args["acceptance"])}
                if bool(args.get("technical")) != bool(args.get("plan")):
                    raise ProjectError("Register both technical design and development plan")
                if args.get("technical"):
                    value.update({key: document(root, args[key]) for key in ("technical", "plan")})
                if state.get("spec") == value:
                    return state
            state["history"].append({"version": state["version"], "spec": state["spec"],
                                     "decisions": dict(state["decisions"]),
                                     "confirmed_version": state["confirmed_version"],
                                     "workflow": previous_workflow, "at": now()})
            state["version"] = workflow.increment(state["version"])
            state["confirmed_version"] = None
            if command == "decision":
                state["decisions"][args["key"]] = value
                state["spec"] = None
            else:
                state["spec"] = value
            workflow.reset_for_change(root, state, previous_workflow, preserve_requirements=command == "spec")
        elif command == "confirm":
            if state.get("workflow") is not None:
                raise ProjectError("Use project progress to review and approve the technical stage")
            check_spec(root, state, args["version"])
            if not args.get("evidence", "").strip():
                raise ProjectError("Explicit user confirmation evidence is required")
            state["confirmed_version"] = args["version"]
            state["history"].append({"action": "confirm", "version": args["version"],
                                     "evidence": args["evidence"], "at": now()})
        elif command in ("check", "record", "start"):
            if state.get("workflow") is not None:
                wf = workflow.development_ready(root, state)
            check_spec(root, state, args["version"])
            if state["confirmed_version"] != state["version"]:
                raise ProjectError("Current specification is not confirmed")
            if command == "check":
                return {"ready": True, "version": state["version"], "spec": state["spec"]}
            if command == "start":
                if state.get("workflow") is not None:
                    workflow.execute(root, state, "start", stage=wf["current_stage"])
                state["phase"] = {"version": state["version"], "value": "developing", "at": now()}
                state["updated_at"] = now()
                db.execute("UPDATE state SET payload=? WHERE id=1", (json.dumps(state, ensure_ascii=False),))
                return state
            if args.get("kind") not in ("test", "preview", "model") or args.get("status") not in ("passed", "failed", "pending"):
                raise ProjectError("Invalid evidence kind or status")
            if not args.get("detail", "").strip():
                raise ProjectError("Evidence detail is required")
            evidence = {"version": args["version"], "kind": args["kind"],
                        "status": args["status"], "detail": args["detail"], "at": now()}
            if state.get("workflow") is not None:
                stage = wf["current_stage"]
                if wf["stages"][stage]["status"] != "working":
                    raise ProjectError("Start the current stage before recording validation results")
                evidence.update({"stage": stage, "attempt": wf["stages"][stage]["attempt"]})
                wf["revision"] = workflow.increment(wf["revision"])
            state["evidence"].append(evidence)
        else:
            raise ProjectError("Unknown command")
        state["updated_at"] = now()
        db.execute("INSERT INTO state VALUES(1,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",
                   (json.dumps(state, ensure_ascii=False),))
        return state


def execute(root, command, **args):
    try:
        return _execute(root, command, **args)
    except workflow.WorkflowError as error:
        raise ProjectError(str(error)) from error


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workspace", required=True)
    commands = parser.add_subparsers(dest="command", required=True)
    init = commands.add_parser("init")
    init.add_argument("--title", required=True)
    init.add_argument("--idea", required=True)
    commands.add_parser("status")
    decision = commands.add_parser("decision")
    for key in ("key", "value", "source"):
        decision.add_argument("--" + key, required=True)
    spec = commands.add_parser("spec")
    spec.add_argument("--prd", required=True)
    spec.add_argument("--acceptance", required=True)
    spec.add_argument("--technical")
    spec.add_argument("--plan")
    commands.add_parser("workflow-enable")
    for name in ("workflow-start", "workflow-check", "workflow-submit"):
        sub = commands.add_parser(name)
        sub.add_argument("--version", type=int)
        sub.add_argument("--stage", choices=workflow.STAGES, required=name != "workflow-check")
        if name == "workflow-submit":
            sub.add_argument("--documents", required=True)
            sub.add_argument("--checklist", required=True)
            sub.add_argument("--screenshot")
            sub.add_argument("--instructions")
    for name in ("confirm", "check", "record", "start"):
        sub = commands.add_parser(name)
        sub.add_argument("--version", required=True, type=int)
        if name == "confirm":
            sub.add_argument("--evidence", required=True)
        if name == "record":
            sub.add_argument("--kind", choices=("test", "preview", "model"), required=True)
            sub.add_argument("--status", choices=("passed", "failed", "pending"), required=True)
            sub.add_argument("--detail", required=True)
    options = vars(parser.parse_args())
    root, command = options.pop("workspace"), options.pop("command")
    try:
        print(json.dumps(execute(root, command, **options), ensure_ascii=False, indent=2))
    except (ProjectError, OSError, sqlite3.Error) as error:
        print(json.dumps({"error": str(error)}, ensure_ascii=False))
        raise SystemExit(1)


if __name__ == "__main__":
    main()
