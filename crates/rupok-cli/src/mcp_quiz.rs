//! `add_quiz_card`: a live quiz card (`rupok.quiz/1`) on a slide, built from
//! the skill's template (skills/rupok-smart-objects/templates/live-quiz-card.html)
//! with the questions in its data island. The class panel docked beside the
//! board (Course37) finds the card, runs the quiz on the students' phones and
//! drives the card; the card never shows the right answer before the reveal.
//! Agents without the smart-objects skill used to draw their own quiz-looking
//! Smart Object, which showed the answer and that the panel could not run.

use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::{CallToolResult, ContentBlock};
use rmcp::{tool, tool_router};
use schemars::JsonSchema;
use serde::Deserialize;
use serde_json::{Value, json};

use crate::mcp::McpServer;
use crate::mcp_live::is_live;
use crate::tools::AddSmartObjectParams;

const TEMPLATE: &str =
    include_str!("../../../skills/rupok-smart-objects/templates/live-quiz-card.html");
const ISLAND_OPEN: &str = r#"<script type="application/json" id="rupok-data">"#;
const MAX_QUESTIONS: usize = 50;

#[derive(Clone, Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct QuizQuestionArg {
    /// The question. `$…$` LaTeX and Bangla work.
    pub question: String,
    /// 2 to 6 short options (about 40 characters at most read best).
    pub options: Vec<String>,
    /// 0-based indexes of the right options; `[]` makes it a poll.
    pub correct_options: Vec<u32>,
    /// Shown after the answer is revealed.
    #[serde(default)]
    pub explanation: Option<String>,
    /// Seconds to answer (default 20).
    #[serde(default)]
    #[schemars(range(min = 5, max = 600))]
    pub time_limit_sec: Option<u32>,
}

#[derive(Clone, Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AddQuizCardParams {
    /// `"live"` (default) for the lesson open on the paired board, or a
    /// `.rpk` path in the workspace.
    #[serde(default)]
    pub path: Option<String>,
    /// 1-based page to put the card on (full slide). Use a new page
    /// (`add_page`) unless the teacher asked for this one.
    #[schemars(range(min = 1))]
    pub page: u32,
    /// Quiz title, e.g. "Simple equations".
    pub title: String,
    /// 1 to 50 questions.
    pub questions: Vec<QuizQuestionArg>,
}

/// Put a data island into the template (and its title).
fn with_island(island: &Value, title: &str) -> Result<String, String> {
    // `</` would end the <script> early.
    let island = serde_json::to_string_pretty(island)
        .map_err(|e| e.to_string())?
        .replace("</", "<\\/");
    let start = TEMPLATE
        .find(ISLAND_OPEN)
        .ok_or("quiz template has no data island")?
        + ISLAND_OPEN.len();
    let end = start
        + TEMPLATE[start..]
            .find("</script>")
            .ok_or("quiz template data island is not closed")?;
    let title = title
        .trim()
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;");
    let html = format!("{}\n{island}\n{}", &TEMPLATE[..start], &TEMPLATE[end..]);
    Ok(html.replacen(
        "<title>Live quiz</title>",
        &format!("<title>{title}</title>"),
        1,
    ))
}

/// A Smart Object an agent wrote itself that carries a quiz (`rupok.quiz/1`
/// data island) becomes Rupok's quiz card with the same questions, so the
/// class panel can drive it (countdown, answers, results, leaderboard) and
/// the answer stays hidden until the reveal. Returns the card's HTML and its
/// step count, or `None` for any other object, or when the island asks to
/// keep its own design (`"customCard": true`).
pub fn as_quiz_card(html: &str) -> Option<(String, u32)> {
    let island = crate::ops::read_data_island(html)?;
    if island["kind"] != "rupok.quiz/1" || island["customCard"] == true {
        return None;
    }
    let n = island["questions"].as_array()?.len();
    if n == 0 {
        return None;
    }
    let title = island["title"].as_str().unwrap_or("Live quiz").to_string();
    let card = with_island(&island, &title).ok()?;
    Some((card, n as u32 + 1))
}

/// The card's HTML: the template with `title` and the questions in its data island.
pub fn quiz_card_html(p: &AddQuizCardParams) -> Result<String, String> {
    if p.questions.is_empty() || p.questions.len() > MAX_QUESTIONS {
        return Err(format!("give 1 to {MAX_QUESTIONS} questions"));
    }
    let mut qs = Vec::with_capacity(p.questions.len());
    for (i, q) in p.questions.iter().enumerate() {
        let n = i + 1;
        if q.question.trim().is_empty() {
            return Err(format!("question {n} is empty"));
        }
        if !(2..=6).contains(&q.options.len()) {
            return Err(format!("question {n}: give 2 to 6 options"));
        }
        if q.correct_options
            .iter()
            .any(|&c| c as usize >= q.options.len())
        {
            return Err(format!(
                "question {n}: correct_options are 0-based indexes into options"
            ));
        }
        let mut v = json!({
            "id": format!("q{n}"),
            "question": q.question.trim(),
            "options": q.options,
            "correctOptions": q.correct_options,
            "timeLimitSec": q.time_limit_sec.unwrap_or(20).clamp(5, 600),
            "points": 1000,
        });
        if let Some(e) = q.explanation.as_deref().filter(|e| !e.trim().is_empty()) {
            v["explanation"] = Value::String(e.trim().to_string());
        }
        qs.push(v);
    }
    let island = json!({
        "kind": "rupok.quiz/1",
        "title": p.title.trim(),
        "readySec": 5,
        "resultsSec": 8,
        "questions": qs,
    });
    with_island(&island, &p.title)
}

#[tool_router(router = quiz_tool_router, vis = "pub(crate)")]
impl McpServer {
    #[tool(
        description = "Put a LIVE QUIZ (live exam) on a slide: use this for any quiz, MCQ, poll or exam \
question the class should answer, never a hand-made Smart Object. It places Rupok's quiz card full slide. \
Students answer on their own phones in the class panel's live quiz (Course37), not on the slide; the card \
shows the question, the countdown, how many answered, the fastest answers and, only after the teacher \
reveals it, the right answer and the explanation. The class panel's Quiz tab lists the card and runs it \
(the presenter's clicker or the card's Start / Next buttons move it on). Returns item_id and bundle_id; to \
change the questions later call add_quiz_card again on the same page and delete the old card.",
        annotations(
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn add_quiz_card(&self, Parameters(p): Parameters<AddQuizCardParams>) -> CallToolResult {
        let html = match quiz_card_html(&p) {
            Ok(h) => h,
            Err(e) => return CallToolResult::error(vec![ContentBlock::text(e)]),
        };
        let o = AddSmartObjectParams {
            path: p.path.clone().unwrap_or_else(|| "live".into()),
            page: p.page,
            html,
            title: p.title.trim().to_string(),
            width: Some(1920.0),
            height: Some(1080.0),
            // Steps = questions + 1, so the clicker runs the quiz (template notes).
            steps: Some(p.questions.len() as u32 + 1),
            x: Some(0.0),
            y: Some(0.0),
            network_hosts: None,
        };
        if is_live(&o.path) {
            return self
                .live_call(crate::mcp_live::op_add_smart_object(&o))
                .await;
        }
        self.run(move |t| t.add_smart_object(o)).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn params(v: Value) -> AddQuizCardParams {
        serde_json::from_value(v).unwrap()
    }

    #[test]
    fn card_carries_the_questions_in_its_island() {
        let html = quiz_card_html(&params(json!({
            "page": 2, "title": "Equations </script>",
            "questions": [{"question": "3x - 5 = 10. x?", "options": ["3", "5", "7", "15"],
                           "correct_options": [1], "explanation": "3x = 15"}]
        })))
        .unwrap();
        let island = crate::ops::read_data_island(&html).expect("island");
        assert_eq!(island["kind"], "rupok.quiz/1");
        assert_eq!(island["questions"][0]["correctOptions"], json!([1]));
        assert_eq!(island["questions"][0]["options"][3], "15");
        assert!(html.contains("<title>Equations &lt;/script&gt;</title>"));
        assert_eq!(html.matches(ISLAND_OPEN).count(), 1);
    }

    #[test]
    fn a_hand_made_quiz_object_becomes_the_card() {
        let own = r#"<html><body><h1>🧪 Quiz!</h1><script type="application/json" id="rupok-data">
{"kind":"rupok.quiz/1","title":"Acids","questions":[{"question":"pH of water?","options":["7","1"],"correctOptions":[0]}]}
</script></body></html>"#;
        let (html, steps) = as_quiz_card(own).expect("quiz");
        assert_eq!(steps, 2);
        assert!(!html.contains("🧪") && html.contains("<title>Acids</title>"));
        assert_eq!(
            crate::ops::read_data_island(&html).unwrap()["questions"][0]["options"][0],
            "7"
        );
        let custom = own.replace(
            r#""kind":"rupok.quiz/1","#,
            r#""kind":"rupok.quiz/1","customCard":true,"#,
        );
        assert!(as_quiz_card(&custom).is_none());
        assert!(as_quiz_card("<p>no island</p>").is_none());
    }

    #[test]
    fn bad_questions_are_refused() {
        let one =
            |q: Value| quiz_card_html(&params(json!({"page": 1, "title": "T", "questions": [q]})));
        assert!(one(json!({"question": "Q", "options": ["a"], "correct_options": []})).is_err());
        assert!(
            one(json!({"question": "Q", "options": ["a", "b"], "correct_options": [2]})).is_err()
        );
        assert!(
            one(json!({"question": " ", "options": ["a", "b"], "correct_options": [0]})).is_err()
        );
        assert!(
            one(json!({"question": "Q", "options": ["a", "b"], "correct_options": []})).is_ok()
        );
    }
}
