//! Computer Use approvals scoped to an explicitly approved app and CLI thread.
//! Contract verified against the installed CUA computer-use-policy.js and the
//! current CLI's McpServerElicitationRequest{Params,Response} schemas.
use std::collections::{HashMap, HashSet, hash_map};

use serde_json::{Value, json};

#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub(super) struct AppApproval {
    server: String,
    thread: String,
    app: String,
    policy: String,
}

impl AppApproval {
    fn parse(params: &Value) -> Option<Self> {
        let meta = params.get("_meta")?;
        if params.get("mode")?.as_str()? != "form"
            || meta.get("codex_approval_kind")?.as_str()? != "mcp_tool_call"
            || meta.get("connector_id")?.as_str()? != "computer-use"
            || !meta.get("persist")?.as_array()?.iter().any(|v| v == "session")
            || !params
                .get("requestedSchema")?
                .get("properties")?
                .as_object()?
                .is_empty()
        {
            return None;
        }
        let target = meta.get("tool_params")?.as_object()?;
        if target.len() != 1 {
            return None;
        }
        let nonempty = |v: &Value| v.as_str().filter(|s| !s.trim().is_empty()).map(str::to_owned);
        Some(Self {
            server: nonempty(params.get("serverName")?)?,
            thread: nonempty(params.get("threadId")?)?,
            app: nonempty(target.get("app")?)?,
            // A changed policy/warning requires a fresh human decision.
            policy: json!([meta.get("riskLevel"), meta.get("subtitle")]).to_string(),
        })
    }
}

#[derive(Default)]
pub(super) struct PendingToolApprovals {
    pending: HashMap<String, String>,
    elicitation: HashMap<String, Option<AppApproval>>,
    // In-memory only: destroyed with this backend/session. Never a global grant.
    session_grants: HashSet<AppApproval>,
    auto_answered: HashSet<String>,
}

impl PendingToolApprovals {
    pub fn insert(&mut self, id: String, title: String) {
        self.pending.insert(id, title);
    }

    pub fn iter(&self) -> hash_map::Iter<'_, String, String> {
        self.pending.iter()
    }

    pub fn remove(&mut self, id: &str) -> Option<String> {
        self.elicitation.remove(id);
        self.pending.remove(id)
    }

    pub fn register_elicitation(&mut self, id: &str, params: &Value) -> bool {
        let approval = AppApproval::parse(params);
        if approval.as_ref().is_some_and(|key| self.session_grants.contains(key)) {
            self.auto_answered.insert(id.to_owned());
            return true;
        }
        self.insert(id.to_owned(), "Elicitation".to_owned());
        self.elicitation.insert(id.to_owned(), approval);
        false
    }

    /// These requests never raised a Permission event; their acknowledgements
    /// must not decrement the reducer's counter for another human approval.
    pub fn consume_auto_resolution(&mut self, raw_id: &str) -> bool {
        self.auto_answered.remove(raw_id) || self.auto_answered.remove(&format!("elicit:{raw_id}"))
    }

    pub fn metadata(&self, id: &str) -> Option<Value> {
        self.elicitation.get(id).map(|key| {
            json!({"elicitation": true, "allow_session": key.is_some(),
                "app": key.as_ref().map(|key| &key.app)})
        })
    }

    pub fn session_approval(&self, id: &str) -> Option<AppApproval> {
        self.elicitation.get(id).and_then(Clone::clone)
    }

    pub fn remember(&mut self, approval: AppApproval) {
        self.session_grants.insert(approval);
    }
}
