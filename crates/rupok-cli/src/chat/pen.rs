//! The magic pen on the teacher's own agent: their Claude, ChatGPT or Gemini
//! subscription draws, with no API key.
//!
//! A pen ask must not wait for the chat or land in its history, so the pen
//! has its own ACP session on the same agent process: no tools, a one-line
//! system prompt, low effort. Starting a session takes seconds, so one is
//! kept ready (`pen_warm`, sent when the teacher picks the Magic pen) and a
//! fresh one replaces it after each ask. Frames: docs/ai-agents.md § "`chat`".

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use agent_client_protocol::Agent;
use agent_client_protocol::v1::ConnectionTo;
use agent_client_protocol::v1::schema::CancelNotification;
use serde_json::{Value, json};
use tokio::sync::mpsc;

use super::{Out, PromptCaps, Sess, adapt, cast, describe, raw};
use crate::chat::agents::AgentInfo;

/// Replaces the coding agent's own system prompt (agents that take one).
const SYSTEM: &str = "You are the pen of a classroom whiteboard. Each message holds complete \
instructions and one request. Answer with exactly the output it asks for and nothing else: no \
greeting, no explanation, no tools.";

/// The pen's sessions on this agent, each with the ask it is answering
/// (`null`: none, so what it still says is dropped).
#[derive(Clone, Default)]
pub(super) struct Pens(Arc<Mutex<HashMap<String, Value>>>);

impl Pens {
    /// The ask a pen session is answering; `None` for a session of the chat.
    pub(super) fn ask(&self, session: &str) -> Option<Value> {
        self.0
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .get(session)
            .cloned()
    }

    fn set(&self, session: &str, ask: Value) {
        self.0
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .insert(session.to_string(), ask);
    }

    fn forget(&self, session: &str) {
        self.0
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .remove(session);
    }

    /// A session update. `false`: the session is the chat's, not the pen's.
    pub(super) fn update(&self, session: &str, update: &Value, out: &Out) -> bool {
        let Some(id) = self.ask(session) else {
            return false;
        };
        if !id.is_null()
            && update["sessionUpdate"] == "agent_message_chunk"
            && let Some(text) = update["content"]["text"].as_str()
        {
            out.frame(json!({"t": "pen_text", "id": id, "text": text}));
        }
        true
    }
}

/// What the pen needs to know about its agent.
pub(super) struct PenAgent {
    pub info: AgentInfo,
    pub cwd: std::path::PathBuf,
    pub caps: PromptCaps,
    /// `session/close`: a used session can be thrown away for a fresh one.
    pub can_close: bool,
}

async fn open(
    cx: &ConnectionTo<Agent>,
    agent: &PenAgent,
    pens: &Pens,
) -> Result<Sess, agent_client_protocol::Error> {
    let r = raw(
        cx,
        "session/new",
        json!({
            "cwd": agent.cwd, "mcpServers": [],
            // Claude Code's adapter; other agents ignore it.
            "_meta": {"systemPrompt": SYSTEM, "disableBuiltInTools": true},
        }),
    )
    .await?;
    let id = r["sessionId"].as_str().unwrap_or_default().to_string();
    pens.set(&id, Value::Null);
    let mut sess = Sess::from_reply(id, &r);
    // The first line should come in about a second: no long thinking.
    let effort = sess
        .config
        .as_array()
        .and_then(|a| a.iter().find(|o| o["id"] == "effort"))
        .is_some_and(|o| o["options"].to_string().contains("\"low\""));
    if effort {
        set_option(cx, &mut sess, "effort", "low").await;
    }
    Ok(sess)
}

/// Set a session option; an agent that refuses keeps its own default.
async fn set_option(cx: &ConnectionTo<Agent>, sess: &mut Sess, id: &str, value: &str) {
    let r = raw(
        cx,
        "session/set_config_option",
        json!({"sessionId": sess.id, "configId": id, "value": value}),
    )
    .await;
    if let Some(c) = r
        .ok()
        .and_then(|r| r.get("configOptions").cloned())
        .filter(Value::is_array)
    {
        sess.config = c;
    }
}

async fn set_model(cx: &ConnectionTo<Agent>, sess: &mut Sess, model: &str) {
    if let Some(id) = sess.model_option() {
        let now = sess
            .config
            .as_array()
            .and_then(|a| a.iter().find(|o| o["id"] == id.as_str()))
            .map(|o| o["currentValue"].clone());
        if now != Some(json!(model)) {
            set_option(cx, sess, &id, model).await;
        }
    } else if sess.models.is_object() && sess.models["currentModelId"] != model {
        let params = json!({"sessionId": sess.id, "modelId": model});
        if raw(cx, "session/set_model", params).await.is_ok() {
            sess.models["currentModelId"] = json!(model);
        }
    }
}

/// The pen's loop, beside the chat's: one ask at a time, the newest wins.
pub(super) async fn run(
    cx: ConnectionTo<Agent>,
    agent: PenAgent,
    pens: Pens,
    mut rx: mpsc::UnboundedReceiver<Value>,
    out: Out,
) {
    let mut ready: Option<Sess> = None;
    let mut next: Option<Value> = None;
    loop {
        let Some(f) = (match next.take() {
            Some(f) => Some(f),
            None => rx.recv().await,
        }) else {
            return;
        };
        let asks = f["t"] == "pen";
        if !asks && f["t"] != "pen_warm" {
            continue; // a Stop that came after the end
        }
        let id = f["id"].clone();
        let opened = match ready.take() {
            Some(s) => Ok(s),
            None => open(&cx, &agent, &pens).await,
        };
        let mut sess = match opened {
            Ok(s) => s,
            Err(e) => {
                if asks {
                    let (code, extra) = describe(&e.to_string(), &agent.info);
                    out.frame(
                        json!({"t": "pen_done", "id": id, "code": code, "error": extra["error"]}),
                    );
                }
                continue;
            }
        };
        if let Some(m) = f["model"].as_str() {
            set_model(&cx, &mut sess, m).await;
        }
        if !asks {
            ready = Some(sess);
            continue;
        }
        let mut blocks = Vec::new();
        if let Some(data) = f["image"].as_str() {
            blocks.push(json!({"type": "image", "mimeType": "image/png", "data": data}));
        }
        blocks.push(json!({"type": "text", "text": f["text"]}));
        pens.set(&sess.id, id.clone());
        let params = json!({"sessionId": sess.id, "prompt": adapt(blocks, agent.caps)});
        let turn = raw(&cx, "session/prompt", params);
        tokio::pin!(turn);
        let result = loop {
            tokio::select! {
                r = &mut turn => break r,
                f = rx.recv() => {
                    let Some(f) = f else { return };
                    let newer = f["t"] == "pen";
                    if newer || (f["t"] == "pen_cancel" && f["id"] == id) {
                        pens.set(&sess.id, Value::Null);
                        if let Ok(n) = cast::<CancelNotification>(json!({"sessionId": sess.id})) {
                            let _ = cx.send_notification(n);
                        }
                    }
                    if newer {
                        next = Some(f);
                    }
                }
            }
        };
        pens.set(&sess.id, Value::Null);
        out.frame(match result {
            Ok(r) => json!({"t": "pen_done", "id": id, "stop_reason": r["stopReason"]}),
            Err(e) => {
                let (code, extra) = describe(&e.to_string(), &agent.info);
                json!({"t": "pen_done", "id": id, "code": code, "error": extra["error"]})
            }
        });
        if agent.can_close {
            let _ = raw(&cx, "session/close", json!({"sessionId": sess.id})).await;
            pens.forget(&sess.id);
            if next.is_none() {
                ready = open(&cx, &agent, &pens).await.ok();
                if let (Some(s), Some(m)) = (ready.as_mut(), f["model"].as_str()) {
                    set_model(&cx, s, m).await;
                }
            }
        } else {
            ready = Some(sess);
        }
    }
}
