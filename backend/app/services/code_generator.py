"""Code Generator Engine - orchestrates LLM and built-in template fallback.

Key upgrades v2:
- Iterative modification support (current_code + history)
- Improved _clean_llm_output with better markdown fence stripping
- LLM failure protection: return current_code instead of overwriting with error
- Python 3.9 compatible
"""
import re
import json
import logging
import asyncio
from typing import AsyncGenerator, Optional, List, Dict
from app.services.llm_service import llm_service
from app.services import builtin_templates
from app.services.file_splitter import split_html_to_files, files_meta
from app.config import settings

logger = logging.getLogger(__name__)


class CodeGenerator:
    """Main code generation engine.

    Uses LLM API when configured, falls back to built-in template engine otherwise.
    """

    async def generate(
        self,
        prompt: str,
        current_code: Optional[str] = None,
        history: Optional[List[Dict[str, str]]] = None,
        model: Optional[str] = None,
    ) -> str:
        """Generate HTML code from a natural language prompt (non-streaming).

        **LLM is the primary path.** Built-in templates are NOT used as a fast
        path for new generations anymore, because that made the LLM effectively
        unreachable and turned "no template match" into a placeholder page.

        Failure policy (never return a placeholder):
        - LLM success -> cleaned output.
        - LLM failure with current_code -> keep current_code (protection).
        - LLM failure without current_code -> try a *matching* builtin template
          (a real runnable page) as an offline fallback; if none matches, RAISE
          so the caller can surface an explicit error (SSE error / HTTP error).
        """
        # --- Primary path: LLM ---
        if settings.llm_enabled:
            try:
                code = await llm_service.generate(
                    prompt, current_code=current_code, history=history, model=model
                )
                cleaned = self._clean_llm_output(code)
                if cleaned:
                    return cleaned
                if code:
                    return code
                raise RuntimeError("LLM 返回空内容")
            except Exception as e:
                logger.warning("LLM generation failed: %s", e)
                if current_code:
                    logger.info("Returning current_code due to LLM failure (protection)")
                    return current_code
                # No current code: allow a *matching* real builtin page as an
                # offline fallback; otherwise surface the real error.
                builtin = builtin_templates.match_builtin(prompt) if not current_code else ""
                if builtin:
                    logger.warning("LLM failed; returning matching builtin template as offline fallback")
                    return builtin
                raise

        # --- LLM not configured ---
        if current_code:
            logger.warning("LLM not configured; keeping current code")
            return current_code
        builtin = builtin_templates.match_builtin(prompt)
        if builtin:
            logger.warning("LLM not configured; returning matching builtin template as offline fallback")
            return builtin
        raise RuntimeError(
            "LLM 未配置（缺少 LLM_API_KEY），且该需求没有可用的内置模板。请配置 LLM_API_KEY 后重试。"
        )

    async def generate_stream(
        self,
        prompt: str,
        current_code: Optional[str] = None,
        history: Optional[List[Dict[str, str]]] = None,
        model: Optional[str] = None,
    ) -> AsyncGenerator[str, None]:
        """Stream-generate HTML code from a prompt.

        **LLM is the primary path.** Yields SSE-ready JSON chunks with a stable
        event contract:

        - {"type":"text","content":"<status/notice>"}      human-readable progress/notice
        - {"type":"chunk","content":"<delta html>"}        streamed delta
        - {"type":"done","content":"<full html>",
           "source":"llm"|"builtin","degraded":<bool>}     final code + origin
        - {"type":"error","message":"<reason>","reason":"<code>",
           "code":"<preserved current code or ''>",
           "project_id":<int|null>,"can_retry":true}       explicit failure

        Failure policy (NEVER a placeholder page):
        - LLM success -> done(source="llm", degraded=false).
        - LLM failure with current_code -> error carrying `code`=current_code
          (frontend preserves existing preview). No done emitted.
        - LLM failure without current_code: if a builtin template matches, emit
          text notice + done(source="builtin", degraded=true) with the real
          runnable template; otherwise emit an explicit error (no placeholder).
        """
        # --- Primary path: LLM streaming ---
        if settings.llm_enabled:
            full_code = ""
            try:
                yield json.dumps({"type": "text", "content": "正在调用大模型生成页面…"})
                async for chunk in llm_service.generate_stream(
                    prompt, current_code=current_code, history=history, model=model
                ):
                    # chunk is now a tuple: ("content", text) or ("think", text)
                    if isinstance(chunk, tuple):
                        chunk_type, chunk_text = chunk
                        if chunk_type == "think":
                            yield json.dumps({"type": "think", "content": chunk_text})
                        elif chunk_type == "content":
                            full_code += chunk_text
                            yield json.dumps({"type": "chunk", "content": chunk_text})
                    else:
                        # Backward compat: plain string
                        full_code += chunk
                        yield json.dumps({"type": "chunk", "content": chunk})

                cleaned = self._clean_llm_output(full_code)
                if not cleaned and full_code:
                    cleaned = full_code
                if not cleaned:
                    raise RuntimeError("LLM 返回内容为空（清洗后无有效 HTML）")
                yield json.dumps({
                    "type": "done",
                    "content": cleaned,
                    "source": "llm",
                    "degraded": False,
                    "files": files_meta(split_html_to_files(cleaned)),
                })
                return
            except Exception as e:
                logger.warning("LLM streaming failed: %s", e)
                reason = self._classify_llm_error(e)
                # Protect existing code when iterating.
                if current_code:
                    yield json.dumps({
                        "type": "error",
                        "message": "本轮未能更新：{msg}。已为你保留当前页面，可稍后重试。".format(msg=str(e)),
                        "reason": reason,
                        "code": current_code,
                        "can_retry": True,
                    })
                    return
                # No current code: only a *matching* real builtin page is an
                # acceptable non-blank fallback; otherwise surface the error.
                builtin = builtin_templates.match_builtin(prompt)
                if builtin:
                    logger.warning("LLM failed; returning matching builtin template as offline fallback")
                    yield json.dumps({
                        "type": "text",
                        "content": "大模型暂时不可用（{msg}），已为你返回离线内置应用。配置好 LLM 后可获得任意定制结果。".format(msg=str(e)),
                    })
                    yield json.dumps({
                        "type": "done",
                        "content": builtin,
                        "source": "builtin",
                        "degraded": True,
                        "files": files_meta(split_html_to_files(builtin)),
                    })
                    return
                yield json.dumps({
                    "type": "error",
                    "message": "生成失败：{msg}".format(msg=str(e)),
                    "reason": reason,
                    "code": "",
                    "can_retry": True,
                })
                return

        # --- LLM not configured ---
        if current_code:
            yield json.dumps({
                "type": "error",
                "message": "LLM 未配置（缺少 LLM_API_KEY），本轮未更新，已为你保留当前页面。",
                "reason": "llm_not_configured",
                "code": current_code,
                "can_retry": True,
            })
            return
        builtin = builtin_templates.match_builtin(prompt)
        if builtin:
            yield json.dumps({
                "type": "text",
                "content": "LLM 未配置，已为你返回离线内置应用。配置 LLM_API_KEY 后可生成任意定制页面。",
            })
            yield json.dumps({
                "type": "done",
                "content": builtin,
                "source": "builtin",
                "degraded": True,
                "files": files_meta(split_html_to_files(builtin)),
            })
            return
        yield json.dumps({
            "type": "error",
            "message": "LLM 未配置（缺少 LLM_API_KEY），且该需求没有可用的内置模板。请联系管理员配置 LLM_API_KEY 后重试。",
            "reason": "llm_not_configured",
            "code": "",
            "can_retry": True,
        })
        return

    @staticmethod
    def _classify_llm_error(e: Exception) -> str:
        """Map an exception to a stable machine-readable reason code."""
        text = str(e).lower()
        if "not configured" in text or "缺少 llm_api_key" in str(e):
            return "llm_not_configured"
        if "空内容" in str(e) or "empty" in text or "0 个 chunk" in str(e):
            return "llm_empty_response"
        if "certificate" in text or "ssl" in text or "verify" in text:
            return "llm_ssl_error"
        if "timeout" in text or "timed out" in text:
            return "llm_timeout"
        if "401" in text or "unauthorized" in text or "invalid api key" in text:
            return "llm_auth_error"
        if "403" in text or "404" in text or "400" in text:
            return "llm_http_error"
        return "llm_error"

    def _clean_llm_output(self, code: str) -> str:
        """Extract HTML from LLM response, removing markdown fences etc.

        Handles multiple edge cases:
        - ```html ... ``` fences
        - ``` ... ``` fences
        - Text before/after the HTML
        - Multiple code blocks (takes the one with <!DOCTYPE)
        - Whitespace and BOM characters
        """
        if not code:
            return ""

        code = code.strip()

        # Remove BOM if present
        if code.startswith("\ufeff"):
            code = code[1:]

        # Strategy 1: Extract from markdown code fences
        # Match ```html ... ``` or ``` ... ```
        fence_pattern = re.compile(r"```(?:html|HTML)?\s*\n?(.*?)```", re.DOTALL)
        fences = fence_pattern.findall(code)
        if fences:
            # Pick the fence that contains <!DOCTYPE or is the longest
            best = ""
            for f in fences:
                f = f.strip()
                if "<!doctype" in f.lower() or "<html" in f.lower():
                    best = f
                    break
                if len(f) > len(best):
                    best = f
            if best:
                code = best

        # Strategy 2: Remove leading/trailing markdown fences (partial matches)
        code = code.strip()
        if code.startswith("```html"):
            code = code[7:]
        elif code.startswith("```HTML"):
            code = code[7:]
        elif code.startswith("```"):
            code = code[3:]
        if code.endswith("```"):
            code = code[:-3]
        code = code.strip()

        # Strategy 3: Extract from <!DOCTYPE to </html>
        doctype_idx = code.lower().find("<!doctype")
        html_end_idx = code.lower().rfind("</html>")
        if doctype_idx != -1 and html_end_idx != -1 and html_end_idx > doctype_idx:
            code = code[doctype_idx : html_end_idx + 7]

        # Strategy 4: If no <!DOCTYPE but has <html, extract from <html to </html>
        if "<!doctype" not in code.lower():
            html_start_idx = code.lower().find("<html")
            html_end_idx2 = code.lower().rfind("</html>")
            if html_start_idx != -1 and html_end_idx2 != -1 and html_end_idx2 > html_start_idx:
                code = code[html_start_idx : html_end_idx2 + 7]

        return code.strip()

    def wrap_preview(self, code: str, title: str = "Preview") -> str:
        """Wrap generated code into a previewable HTML page.

        If the code is already a complete HTML document, return as-is.
        Otherwise, wrap it in a basic HTML structure.
        """
        if not code:
            return ""
        if code.strip().lower().startswith("<!doctype html>"):
            return code

        return "<!DOCTYPE html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"UTF-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n<title>{title}</title>\n<style>\nbody{{margin:0;padding:0;font-family:sans-serif}}\n</style>\n</head>\n<body>\n{code}\n</body>\n</html>".format(title=title, code=code)


code_generator = CodeGenerator()
