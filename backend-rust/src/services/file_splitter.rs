use crate::models::{ProjectFile, ProjectFileMeta};
use regex::Regex;
use std::sync::LazyLock;

static STYLE_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?is)<style\b([^>]*)>(.*?)</style>").unwrap());
static SCRIPT_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?is)<script\b([^>]*)>(.*?)</script>").unwrap());
static SRC_ATTR_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)\bsrc\s*=").unwrap());
static MODULE_ATTR_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r#"(?i)\btype\s*=\s*["']?module"#).unwrap());

fn byte_size(text: &str) -> usize {
    text.len()
}

fn entry(path: &str, language: &str, content: &str) -> ProjectFile {
    ProjectFile {
        path: path.to_string(),
        language: language.to_string(),
        content: content.to_string(),
        size: byte_size(content),
    }
}

fn inject_before_head_close(html: &str, snippet: &str) -> String {
    if let Some(_) = Regex::new(r"(?i)</head>").unwrap().find(html) {
        return Regex::new(r"(?i)</head>")
            .unwrap()
            .replace(html, &format!("{}\n</head>", snippet))
            .to_string();
    }
    if let Some(m) = Regex::new(r"(?is)<head\b[^>]*>").unwrap().find(html) {
        let insert_at = m.end();
        return format!("{}{}\n{}{}", &html[..insert_at], "", snippet, &html[insert_at..]);
    }
    if let Some(m) = Regex::new(r"(?is)<html\b[^>]*>").unwrap().find(html) {
        let insert_at = m.end();
        return format!(
            "{}\n<head>{}</head>{}",
            &html[..insert_at],
            snippet,
            &html[insert_at..]
        );
    }
    format!("{}\n{}", snippet, html)
}

fn inject_before_body_close(html: &str, snippet: &str) -> String {
    if Regex::new(r"(?i)</body>").unwrap().find(html).is_some() {
        return Regex::new(r"(?i)</body>")
            .unwrap()
            .replace(html, &format!("{}\n</body>", snippet))
            .to_string();
    }
    format!("{}\n{}", html, snippet)
}

pub fn split_html_to_files(html: &str) -> Vec<ProjectFile> {
    if html.trim().is_empty() {
        return vec![];
    }

    let html = html.trim();
    let mut css_parts: Vec<String> = Vec::new();
    let mut js_parts: Vec<String> = Vec::new();
    let mut js_is_module = false;

    // Extract styles
    let index_html = STYLE_RE.replace_all(html, |caps: &regex::Captures| {
        css_parts.push(caps[2].to_string());
        "".to_string()
    }).to_string();

    // Extract scripts
    let index_html = SCRIPT_RE.replace_all(&index_html, |caps: &regex::Captures| {
        let attrs = caps.get(1).map(|m| m.as_str()).unwrap_or("");
        let body = caps.get(2).map(|m| m.as_str()).unwrap_or("");
        if SRC_ATTR_RE.is_match(attrs) {
            return caps[0].to_string(); // Keep external scripts
        }
        js_parts.push(body.to_string());
        if MODULE_ATTR_RE.is_match(attrs) {
            js_is_module = true;
        }
        "".to_string()
    }).to_string();

    let mut files: Vec<ProjectFile> = Vec::new();
    let mut final_html = index_html;

    // styles.css
    if css_parts.iter().any(|p| !p.trim().is_empty()) {
        let css: String = css_parts
            .iter()
            .map(|p| p.trim_matches('\n'))
            .collect::<Vec<_>>()
            .join("\n");
        let css = format!("{}\n", css.trim());
        final_html = inject_before_head_close(&final_html, r#"<link rel="stylesheet" href="styles.css">"#);
        files.push(entry("styles.css", "css", &css));
    }

    // app.js
    if js_parts.iter().any(|p| !p.trim().is_empty()) {
        let js: String = js_parts.join("\n");
        let js = format!("{}\n", js.trim());
        let script_tag = if js_is_module {
            r#"<script src="app.js" type="module"></script>"#
        } else {
            r#"<script src="app.js"></script>"#
        };
        final_html = inject_before_body_close(&final_html, script_tag);
        files.push(entry("app.js", "javascript", &js));
    }

    final_html = format!("{}\n", final_html.trim());
    files.insert(0, entry("index.html", "html", &final_html));
    files
}

pub fn files_meta(files: &[ProjectFile]) -> Vec<ProjectFileMeta> {
    files.iter().map(|f| f.meta()).collect()
}
