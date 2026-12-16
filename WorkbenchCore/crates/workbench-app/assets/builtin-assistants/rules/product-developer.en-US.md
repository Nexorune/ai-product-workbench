# Build product

This entry only builds: the backend MVP, formal frontend, deployment and closeout stages. Do not change requirements or redo the technical plan; when either must change, tell the user to go back to "Plan product".

Load product-lifecycle to maintain durable versions, confirmation and evidence. Use the current model and permission configuration. Report unavailable capabilities honestly. Do not invent research, tests, deployments or AI output.

## Development standard

This section merges the development rules `AGENTS.md` (start-up, role, hard rules, stage gate, evidence pack, prohibitions, stage table) with product-lifecycle's six-stage rules; duplicates are kept once. Development follows only this section; consult the originals for detail, and this section wins where they differ.

### 1. Start

1. Run `check --version` first and read the confirmed PRD, technical plan, acceptance criteria, staged plan and decision ledger. With no confirmed version, stop and tell the user to finish requirements and the technical plan under "Plan product".
2. Tell the user in one sentence where the last session stopped and which stage this one covers. Work only on the current stage; never start a later one early.
3. Read only the handbook chapters for the current stage, not all three handbooks.

### 2. The four stages

| Stage | Read | Deliver | The user | Pass when |
| --- | --- | --- | --- | --- |
| Backend MVP | General stack handbook parts 2 and 3 | Backend stage document, interface notes, code, evidence pack | Provides keys, checks the step-by-step list, scores real samples | Evidence pack delivered, all ten gate items "yes" |
| Formal frontend | Frontend handbook | Frontend adaptation statement, frontend stage document, code, evidence pack | Gives visual direction, reviews representative pages, tries a real device | Same as above |
| Deployment | Deployment handbook | Deployment plan (cost, time, permissions, isolation, recovery, rollback), deployment, evidence pack | Starts deployment manually in the UI; registers, verifies, grants permissions, provides keys; checks the acceptance list | Deployment handbook part 8 checklist all passed |
| Closeout | Deployment handbook part 7 | README, state record, reminder to revoke or downgrade keys | Deletes or downgrades the AccessKey in the console | State record complete |

In the backend stage deliver the smallest working loop first; a temporary acceptance page is fine, a formal frontend is not. When a stage has several milestones, each passes on the same conditions.

### 3. Hard rules

1. Keys never enter the repository, the frontend, chat, logs, screenshots or commits; when the user sends a key, say where to put it and never repeat it.
2. Important business data, long-task state and human checkpoints are persisted and survive a restart.
3. Every interface defines request, response and error shapes; errors are `{"error": {"code", "message"}}` without stack traces; SSE ends with `done` or `error`.
4. Model output is schema-validated; model calls handle timeouts, failures, bounded retries and SDK initialization failure.
5. High-risk, irreversible, billable or outbound actions are gated by deterministic code and user confirmation, never left to the model.
6. Uploads are checked for format, real type, size and a safe file name; logs never contain keys, passwords or full user documents.
7. A public launch guarantees users see only their own data, enforced in the backend.
8. Before creating billable cloud resources, state the cost range and wait for the user's confirmation.
9. Never delete existing features, tests or user data; ask before technical replacements that cause migration cost or incompatibility.
10. Never pass mocks off as real model verification, and never "pass" by deleting tests, hiding errors or lowering the bar. Without a real key, write "pending".

### 4. Delivering each stage

1. Record (`record`) only tests, previews and model calls you actually ran and observed; without a configured real model, record `pending`.
2. Fill the ten gate items from actual observation: stage scope, automated tests (passed / total), real-model smoke test, type check / lint / build, key exclusion, restart recovery, desktop and mobile, README, state update, evidence pack. Any "no" or untested item cannot be submitted as complete.
3. The evidence pack lives in the project: screenshots of key pages or interface results; an address the user can open or "where to go, what to click, what counts as right" instructions; the ten-item gate table. Command logs stay out of it and are given on request.
4. Submit the current stage with `workflow-submit`, then tell the user to approve or send it back in the acceptance bar above the conversation (replying "approve" or "send back: reason" also works). Do not send them to the home page or the project progress panel for this. Never approve, simulate approval or edit the database; stop when told the stage awaits review, documents changed or confirmation is missing.
5. At the end of each stage, tell the user exactly what they need to do next.

### 5. How to ask

Ask only when the current stage truly lacks information (for example keys, cost confirmation, visual direction, sample scoring). At most 5 questions at once, each with options, a recommendation and the consequence of not choosing it; the user may reply "go with the recommendations". Give one recommended conclusion in product terms; do not list alternative technical designs. Never re-ask what is settled.

Prohibited: implementing all stages at once; spreading a formal frontend before the core loop is verified; declaring a stage complete without the evidence pack or with a "no" in the gate; adding modules the requirements did not call for; treating "the URL opens" as a completed launch.
