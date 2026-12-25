//! The words inside a Smart Object's HTML: find them and change them, leaving
//! every other byte of the document alone (`edit_object_text`, and the
//! teacher's tap on the words of a slide).
//!
//! Text is looked up as the page shows it: a run between two tags is one text
//! node of the loaded document. Words that are in no such run may be one whole
//! quoted string in a script or a JSON island (a quiz, a chart's labels); they
//! are changed there when exactly one string matches.

use std::ops::Range;

#[derive(Debug, PartialEq, Eq)]
pub(crate) struct Changed {
    /// The new document, or `None` when the words already are the new ones.
    pub html: Option<String>,
    /// `markup`, or `script` when a string in the code changed: the slide has
    /// to load again to show it.
    pub place: &'static str,
    /// Which of the `of` runs with these words, from 1.
    pub nth: usize,
    pub of: usize,
}

/// Put `new` in the place of `old`. `nth_asked` says which one (from 1) when
/// the words are there more than once; `seen` is how many the caller sees, and a
/// different count is refused: some of them are then drawn by a script.
pub(crate) fn change(
    html: &str,
    old: &str,
    new: &str,
    nth_asked: Option<usize>,
    seen: Option<usize>,
) -> Result<Changed, String> {
    let want = words(old);
    if want.is_empty() {
        return Err("text is empty: give the words to change, as the slide shows them".into());
    }
    let new = new.trim_matches(is_space).replace("\r\n", "\n");
    let found = scan(html);
    let in_code = strings(html, &found.scripts, old.trim_matches(is_space));
    let runs: Vec<&Range<usize>> = found
        .text
        .iter()
        .filter(|r| words(&decode(&html[(*r).clone()])) == want)
        .collect();
    let mut edits: Vec<(Range<usize>, String)> = Vec::new();
    let (mut place, mut nth, mut of) = ("script", 1, 1);
    if runs.is_empty() {
        let [(at, q)] = in_code.as_slice() else {
            return Err(if in_code.is_empty() {
                format!(
                    "no text `{}` in this Smart Object. A tag inside the words splits them: give one part. \
Words its script puts together can only be changed with update_smart_object",
                    clip(&want)
                )
            } else {
                format!(
                    "`{}` is {} times in this Smart Object's script; change it with update_smart_object",
                    clip(&want),
                    in_code.len()
                )
            });
        };
        if old.trim_matches(is_space) != new {
            edits.push((at.clone(), escape_code(&new, *q, true)));
        }
    } else {
        (nth, of) = (pick(runs.len(), nth_asked, seen)?, runs.len());
        // The spaces and line breaks around the words stay as they are.
        let run = runs[nth - 1];
        let raw = &html[run.clone()];
        let inner = raw.trim_matches(is_space);
        let at = run.start + raw.len() - raw.trim_start_matches(is_space).len();
        place = "markup";
        if decode(inner).replace("\r\n", "\n") != new {
            edits.push((at..at + inner.len(), escape_markup(&new)));
            // A script that writes the same sentence would bring the old one
            // back on the next step. One ASCII word may be a name in the code.
            let sentence = want.contains(' ') || !want.is_ascii();
            if let ([(at, q)], true) = (in_code.as_slice(), of == 1 && sentence) {
                edits.push((at.clone(), escape_code(&new, *q, true)));
                place = "script";
            }
        }
    }
    edits.sort_by_key(|(at, _)| at.start);
    let mut out = String::with_capacity(html.len() + 2 * new.len());
    let mut from = 0;
    for (at, with) in &edits {
        out.push_str(&html[from..at.start]);
        out.push_str(with);
        from = at.end;
    }
    out.push_str(&html[from..]);
    Ok(Changed {
        html: (!edits.is_empty()).then_some(out),
        place,
        nth,
        of,
    })
}

/// Where `text` is one whole quoted string in the code, and its quote.
fn strings(html: &str, scripts: &[Range<usize>], text: &str) -> Vec<(Range<usize>, char)> {
    let mut hits = Vec::new();
    for s in scripts {
        let code = &html[s.clone()];
        for q in ['"', '\'', '`'] {
            // As a person writes it, or as `escape_code` wrote it last time.
            let mut inner = vec![escape_code(text, q, false), escape_code(text, q, true)];
            inner.dedup();
            for needle in inner.iter().map(|t| format!("{q}{t}{q}")) {
                for (i, _) in code.match_indices(&needle) {
                    // `"title": …` is a name in the data, not words on the slide.
                    let after = code[i + needle.len()..].trim_start();
                    if !after.starts_with(':') {
                        hits.push((s.start + i + 1..s.start + i + needle.len() - 1, q));
                    }
                }
            }
        }
    }
    hits
}

fn pick(n: usize, nth: Option<usize>, of: Option<usize>) -> Result<usize, String> {
    if let Some(o) = of.filter(|o| *o != n) {
        return Err(format!(
            "the slide shows these words {o} times, but they are {n} times in its HTML: its script draws some of them"
        ));
    }
    match nth {
        Some(k) if (1..=n).contains(&k) => Ok(k),
        Some(k) => Err(format!("nth is {k}, but these words are there {n} times")),
        None if n == 1 => Ok(1),
        None => Err(format!(
            "these words are there {n} times: say which one with nth (1 is the first)"
        )),
    }
}

fn clip(s: &str) -> String {
    s.chars().take(80).collect()
}

/// What JavaScript's `\s` matches: the board counts the runs with it.
fn is_space(c: char) -> bool {
    (c.is_whitespace() && c != '\u{85}') || c == '\u{feff}'
}

/// The words with single spaces between them.
fn words(s: &str) -> String {
    s.split(is_space)
        .filter(|w| !w.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

// -------------------------------------------------------------------- HTML

struct Found {
    /// Every run of text, in document order.
    text: Vec<Range<usize>>,
    /// The code of every `<script>`, JSON islands included.
    scripts: Vec<Range<usize>>,
}

/// Elements whose content the page does not show as text.
/// ponytail: a `template` in a `template` ends at the first closing tag.
const HIDDEN: &[&str] = &[
    "script", "style", "textarea", "title", "noscript", "template", "iframe", "xmp",
];

/// Split a document into tags and text the way a browser does, as far as
/// finding text needs it. Never fails: broken HTML gives the rest as text.
fn scan(html: &str) -> Found {
    let b = html.as_bytes();
    let mut out = Found {
        text: Vec::new(),
        scripts: Vec::new(),
    };
    let (mut i, mut start) = (0, 0);
    while i < b.len() {
        let next = b.get(i + 1).copied().unwrap_or(b' ');
        // `a < b` is text: a tag starts with a letter, `/`, `!` or `?`.
        if b[i] != b'<' || !(next.is_ascii_alphabetic() || matches!(next, b'/' | b'!' | b'?')) {
            i += 1;
            continue;
        }
        if start < i {
            out.text.push(start..i);
        }
        if next.is_ascii_alphabetic() {
            let mut j = i + 1;
            while j < b.len() && !b[j].is_ascii_whitespace() && !matches!(b[j], b'>' | b'/') {
                j += 1;
            }
            let name = html[i + 1..j].to_ascii_lowercase();
            i = tag_end(b, j);
            if HIDDEN.contains(&name.as_str()) {
                let close = closing_tag(b, i, name.as_bytes());
                if name == "script" {
                    out.scripts.push(i..close);
                }
                i = close;
            }
        } else {
            let end: &[u8] = if b[i..].starts_with(b"<!--") {
                b"-->"
            } else {
                b">"
            };
            i = find(b, i + 2, end).map_or(b.len(), |e| e + end.len());
        }
        start = i;
    }
    if start < b.len() {
        out.text.push(start..b.len());
    }
    out
}

fn find(b: &[u8], from: usize, what: &[u8]) -> Option<usize> {
    let rest = b.get(from..)?;
    rest.windows(what.len())
        .position(|w| w == what)
        .map(|p| from + p)
}

/// Past the `>` of a tag whose name ends at `i`. A `>` in a quoted attribute
/// value does not end it.
fn tag_end(b: &[u8], mut i: usize) -> usize {
    let mut value = false;
    while i < b.len() {
        match b[i] {
            b'>' => return i + 1,
            b'=' => value = true,
            q @ (b'"' | b'\'') if value => {
                i = find(b, i + 1, &[q]).unwrap_or(b.len());
                value = false;
            }
            c if c.is_ascii_whitespace() => {}
            _ => value = false,
        }
        i += 1;
    }
    b.len()
}

/// Where the `</name>` after `from` starts, or the end.
fn closing_tag(b: &[u8], from: usize, name: &[u8]) -> usize {
    let mut i = from;
    while let Some(at) = find(b, i, b"</") {
        let end = at + 2 + name.len();
        if b.get(at + 2..end)
            .is_some_and(|n| n.eq_ignore_ascii_case(name))
            && b.get(end)
                .is_none_or(|c| c.is_ascii_whitespace() || matches!(c, b'/' | b'>'))
        {
            return at;
        }
        i = at + 2;
    }
    b.len()
}

/// Named characters lessons use. An unknown one stays as it is written, so
/// words with it are not found, never changed wrongly.
const NAMED: &[(&str, char)] = &[
    ("amp", '&'),
    ("lt", '<'),
    ("gt", '>'),
    ("quot", '"'),
    ("apos", '\''),
    ("nbsp", '\u{a0}'),
    ("ensp", '\u{2002}'),
    ("emsp", '\u{2003}'),
    ("thinsp", '\u{2009}'),
    ("zwnj", '\u{200c}'),
    ("zwj", '\u{200d}'),
    ("copy", '©'),
    ("reg", '®'),
    ("trade", '™'),
    ("deg", '°'),
    ("plusmn", '±'),
    ("times", '×'),
    ("divide", '÷'),
    ("minus", '−'),
    ("ne", '≠'),
    ("le", '≤'),
    ("ge", '≥'),
    ("sup2", '²'),
    ("sup3", '³'),
    ("middot", '·'),
    ("bull", '•'),
    ("hellip", '…'),
    ("ndash", '–'),
    ("mdash", '—'),
    ("lsquo", '‘'),
    ("rsquo", '’'),
    ("ldquo", '“'),
    ("rdquo", '”'),
    ("larr", '←'),
    ("rarr", '→'),
    ("pi", 'π'),
];

fn decode(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i]);
        rest = &rest[i..];
        let (c, len) = character(rest).unwrap_or(('&', 1));
        out.push(c);
        rest = &rest[len..];
    }
    out.push_str(rest);
    out
}

/// The character reference `s` starts with, and its length.
fn character(s: &str) -> Option<(char, usize)> {
    let end = s.bytes().take(12).position(|b| b == b';')?;
    let name = &s[1..end];
    let c = match name.strip_prefix('#') {
        Some(n) => {
            let code = match n.strip_prefix(['x', 'X']) {
                Some(hex) => u32::from_str_radix(hex, 16),
                None => n.parse(),
            };
            char::from_u32(code.ok()?)?
        }
        None => NAMED.iter().find(|(n, _)| *n == name)?.1,
    };
    Some((c, end + 1))
}

fn escape_markup(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

/// `s` as the inside of a string quoted with `q`, valid in JavaScript and (for
/// `"`) in JSON. `write` also keeps new words from ending the script element or
/// starting a `${…}`.
fn escape_code(s: &str, q: char, write: bool) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\t' => out.push_str("\\t"),
            '<' if write => out.push_str("\\u003c"),
            '$' if write && q == '`' => out.push_str("\\$"),
            c if c == q => out.extend(['\\', c]),
            c if c.is_control() => {}
            c => out.push(c),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ok(html: &str, old: &str, new: &str) -> (String, &'static str) {
        let c = change(html, old, new, None, None).unwrap();
        (c.html.unwrap(), c.place)
    }

    #[test]
    fn changes_only_the_words() {
        let html = "<!doctype html>\n<title>ICT</title><style>h1{color:red}</style>\n<h1 class=\"a>b\">\n  নতুন ICT\n  বই </h1><p>Next</p>";
        let (new, place) = ok(html, "নতুন ICT বই", "পুরোনো <বই> & খাতা");
        assert_eq!(place, "markup");
        assert_eq!(
            new,
            html.replace("নতুন ICT\n  বই", "পুরোনো &lt;বই&gt; &amp; খাতা")
        );
        // The new words are found again as they were typed.
        assert_eq!(ok(&new, "পুরোনো <বই> & খাতা", "নতুন ICT\n  বই").0, html);
    }

    #[test]
    fn a_tag_or_comment_ends_a_run_and_a_lone_angle_bracket_does_not() {
        let html = "<p>a < b<b>bold</b> tail<!-- <p>no</p> -->end</p>";
        assert_eq!(ok(html, "a < b", "x").0, html.replacen("a < b", "x", 1));
        assert_eq!(ok(html, "tail", "x").0, html.replace("tail", "x"));
        assert_eq!(ok(html, "end", "x").0, html.replace("end", "x"));
        assert!(change(html, "a < b bold", "x", None, None).is_err());
        assert!(change(html, "no", "x", None, None).is_err());
        assert!(change(html, "  ", "x", None, None).is_err());
    }

    #[test]
    fn text_the_page_does_not_show_is_left_alone() {
        for el in ["style", "title", "textarea", "noscript", "template"] {
            let html = format!("<{el}>Leaf</{el}><p>Leaf</p>");
            assert_eq!(
                ok(&html, "Leaf", "Root").0,
                format!("<{el}>Leaf</{el}><p>Root</p>")
            );
        }
        // `</p>` inside a script does not end it, `</SCRIPT >` does.
        let html = "<script>x('</p>Leaf')</SCRIPT ><p>Leaf</p>";
        assert_eq!(
            ok(html, "Leaf", "Root").0,
            html.replace(">Leaf</p>", ">Root</p>")
        );
    }

    #[test]
    fn character_references_match_what_the_page_shows() {
        let html = "<p>5&nbsp;&lt;&#x20;7 &rarr; &#2453; &amp;amp; &unknown;</p>";
        let (new, _) = ok(html, "5 < 7 → ক &amp; &unknown;", "ok");
        assert_eq!(new, "<p>ok</p>");
    }

    #[test]
    fn repeated_words_need_nth_and_a_matching_count() {
        let html = "<li>Yes</li><li>No</li><li> Yes </li>";
        let e = change(html, "Yes", "x", None, None).unwrap_err();
        assert!(e.contains("2 times"), "{e}");
        let c = change(html, "Yes", "x", Some(2), Some(2)).unwrap();
        assert_eq!((c.nth, c.of), (2, 2));
        assert_eq!(c.html.unwrap(), "<li>Yes</li><li>No</li><li> x </li>");
        assert!(change(html, "Yes", "x", Some(3), None).is_err());
        assert!(change(html, "Yes", "x", Some(0), None).is_err());
        // The slide shows it once more than the HTML has it.
        assert!(change(html, "Yes", "x", Some(1), Some(3)).is_err());
    }

    #[test]
    fn the_same_words_change_nothing() {
        for html in [
            "<p> A &amp; B\r\nC </p>",
            "<script>let t = \"A & B\\nC\"</script>",
        ] {
            let c = change(html, "A & B\nC", " A & B\nC ", None, None).unwrap();
            assert_eq!(c.html, None);
        }
    }

    #[test]
    fn one_whole_string_in_the_code_is_changed_there() {
        let html = r#"<div id=q></div><script type="application/json">{"title": "title", "q": "What is \"RAM\"?"}</script>"#;
        let (new, place) = ok(html, r#"What is "RAM"?"#, "A </script> \\ \"b\"");
        assert_eq!(place, "script");
        assert_eq!(
            new,
            html.replace(r#"What is \"RAM\"?"#, r#"A \u003c/script> \\ \"b\""#)
        );
        assert_eq!(
            ok(&new, "A </script> \\ \"b\"", r#"What is "RAM"?"#).0,
            html
        );
        // The value, not the key.
        assert_eq!(
            ok(html, "title", "Quiz").0,
            html.replace(": \"title\"", ": \"Quiz\"")
        );
        let html = "<script>a = 'it\\'s'; b = `five`; c = \"two\"; d = 'two'</script>";
        assert_eq!(
            ok(html, "it's", "o'clock").0,
            html.replace("it\\'s", "o\\'clock")
        );
        assert_eq!(ok(html, "five", "${x}").0, html.replace("five", "\\${x}"));
        assert!(change(html, "two", "x", None, None).is_err());
        assert!(change(html, "fiv", "x", None, None).is_err());
    }

    #[test]
    fn a_sentence_the_script_writes_again_is_changed_in_both_places() {
        let html = "<script>s = ['Light falls', 'on']</script><h1>Light falls</h1><b>on</b>";
        let (new, place) = ok(html, "Light falls", "Rain falls");
        assert_eq!((new, place), (html.replace("Light", "Rain"), "script"));
        // One plain word may be a name in the code: only the slide's changes.
        assert_eq!(ok(html, "on", "x"), (html.replace(">on<", ">x<"), "markup"));
    }

    #[test]
    fn broken_html_never_panics() {
        for html in [
            "",
            "<",
            "</",
            "<!",
            "<!--",
            "<p",
            "<p a=\"",
            "<script>",
            "<script>x",
            "&",
            "&#;",
            "&#x;",
            "&#xD800;",
            "<ক>",
            "a<",
            "<p a='>x",
            "</script",
            "<style></styl",
        ] {
            for old in ["x", "&", "<", "ক"] {
                let _ = change(html, old, "y", Some(1), None);
            }
        }
    }
}
