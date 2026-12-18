"""Split a single-file HTML document into a small multi-file project.

Low-risk contract (see outputs/file-tree-api.md):
- Generation still produces ONE self-contained HTML document (LLM primary path).
- This module only *derives* a virtual file tree from that document so the UI
  can show a directory tree and preview each file. It does NOT change runtime
  behaviour: the original single-file HTML is still stored in
  ``Project.html_content`` and keeps being used for iframe preview / share links
  (using the split files as-is in a live preview could break relative paths).

Rules:
- Inline ``<style>...</style>`` blocks  -> ``styles.css``
- Inline ``<script>...</script>`` blocks WITHOUT ``src`` -> ``app.js``
  (external ``<script src=...>`` are left untouched in index.html)
- ``index.html`` is rewritten to reference the extracted files.
- No inline style/script -> only ``index.html`` is returned.

Every returned entry: ``{"path", "language", "content", "size"}`` where
``size`` is the UTF-8 byte length of ``content``.
"""
import re
from typing import Dict, List

_STYLE_RE = re.compile(r"<style\b([^>]*)>(.*?)</style>", re.DOTALL | re.IGNORECASE)
_SCRIPT_RE = re.compile(r"<script\b([^>]*)>(.*?)</script>", re.DOTALL | re.IGNORECASE)
_SRC_ATTR_RE = re.compile(r"\bsrc\s*=", re.IGNORECASE)
_MODULE_ATTR_RE = re.compile(r"\btype\s*=\s*[\"']?module", re.IGNORECASE)


def _byte_size(text: str) -> int:
    return len(text.encode("utf-8"))


def _entry(path: str, language: str, content: str) -> Dict:
    return {
        "path": path,
        "language": language,
        "content": content,
        "size": _byte_size(content),
    }


def _inject_before_head_close(html: str, snippet: str) -> str:
    if re.search(r"</head>", html, re.IGNORECASE):
        return re.sub(r"</head>", snippet + "\n</head>", html, count=1, flags=re.IGNORECASE)
    m = re.search(r"<head\b[^>]*>", html, re.IGNORECASE)
    if m:
        insert_at = m.end()
        return html[:insert_at] + "\n" + snippet + html[insert_at:]
    m = re.search(r"<html\b[^>]*>", html, re.IGNORECASE)
    if m:
        insert_at = m.end()
        return html[:insert_at] + "\n<head>" + snippet + "</head>" + html[insert_at:]
    return snippet + "\n" + html


def _inject_before_body_close(html: str, snippet: str) -> str:
    if re.search(r"</body>", html, re.IGNORECASE):
        return re.sub(r"</body>", snippet + "\n</body>", html, count=1, flags=re.IGNORECASE)
    return html + "\n" + snippet


def split_html_to_files(html: str) -> List[Dict]:
    """Split a single HTML document into a virtual multi-file project.

    Returns a list ordered as ``index.html`` (if any content), then
    ``styles.css`` / ``app.js`` when inline blocks were found.
    """
    if not html or not html.strip():
        return []

    html = html.strip()
    css_parts: List[str] = []
    js_parts: List[str] = []
    js_is_module = False

    def _style_sub(m: "re.Match") -> str:
        css_parts.append(m.group(2))
        return ""

    def _script_sub(m: "re.Match") -> str:
        nonlocal js_is_module
        attrs = m.group(1) or ""
        body = m.group(2) or ""
        if _SRC_ATTR_RE.search(attrs):
            # External script: keep exactly as-is in index.html.
            return m.group(0)
        js_parts.append(body)
        if _MODULE_ATTR_RE.search(attrs):
            js_is_module = True
        return ""

    index_html = _STYLE_RE.sub(_style_sub, html)
    index_html = _SCRIPT_RE.sub(_script_sub, index_html)

    files: List[Dict] = []

    # --- styles.css ---
    if any(p.strip() for p in css_parts):
        css = "\n".join(part.strip("\n") for part in css_parts).strip() + "\n"
        index_html = _inject_before_head_close(
            index_html, '<link rel="stylesheet" href="styles.css">'
        )
        files.append(_entry("styles.css", "css", css))

    # --- app.js ---
    if any(p.strip() for p in js_parts):
        js = "\n".join(js_parts).strip() + "\n"
        script_tag = '<script src="app.js"></script>'
        if js_is_module:
            script_tag = '<script src="app.js" type="module"></script>'
        index_html = _inject_before_body_close(index_html, script_tag)
        files.append(_entry("app.js", "javascript", js))

    index_html = index_html.strip() + "\n"
    files.insert(0, _entry("index.html", "html", index_html))
    return files


def files_meta(files: List[Dict]) -> List[Dict]:
    """Return metadata-only view (path/language/size) for SSE/API payloads."""
    return [
        {
            "path": f.get("path"),
            "language": f.get("language", ""),
            "size": f.get("size", 0),
        }
        for f in files
    ]
