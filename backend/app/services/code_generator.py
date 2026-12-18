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
        """Generate HTML code from a natural language prompt.

        For iterative modification, pass current_code and history.
        Tries LLM first, falls back to built-in templates.
        Returns complete HTML string.
        """
        # For new generation (no current_code), try built-in match first (fast path)
        if not current_code:
            builtin = builtin_templates.match_builtin(prompt)
            if builtin:
                logger.info("Matched built-in template for prompt")
                return builtin

        # Try LLM if configured
        if settings.llm_enabled:
            try:
                code = await llm_service.generate(
                    prompt, current_code=current_code, history=history, model=model
                )
                cleaned = self._clean_llm_output(code)
                if cleaned:
                    return cleaned
                # If cleaning resulted in empty, but we have LLM output, return raw
                if code:
                    return code
            except Exception as e:
                logger.warning("LLM generation failed: {error}".format(error=e))
                # Failure protection: return current_code if available
                if current_code:
                    logger.info("Returning current_code due to LLM failure (protection)")
                    return current_code

        # Fallback: built-in template or default page
        if not current_code:
            builtin = builtin_templates.match_builtin(prompt)
            if builtin:
                return builtin
            return builtin_templates.default_page(prompt)
        else:
            # If we have current_code and LLM failed, return the current_code
            return current_code

    async def generate_stream(
        self,
        prompt: str,
        current_code: Optional[str] = None,
        history: Optional[List[Dict[str, str]]] = None,
        model: Optional[str] = None,
    ) -> AsyncGenerator[str, None]:
        """Stream-generate HTML code from a prompt.

        For iterative modification, pass current_code and history.
        Yields SSE-ready JSON chunks.
        On LLM failure with current_code available, yields current_code (protection).
        """
        # For new generation (no current_code), try built-in match first
        if not current_code:
            builtin = builtin_templates.match_builtin(prompt)
            if builtin:
                yield json.dumps({"type": "chunk", "content": builtin})
                yield json.dumps({"type": "done", "content": builtin})
                return

        # Try LLM streaming
        if settings.llm_enabled:
            full_code = ""
            try:
                async for chunk in llm_service.generate_stream(
                    prompt, current_code=current_code, history=history, model=model
                ):
                    full_code += chunk
                    yield json.dumps({"type": "chunk", "content": chunk})

                cleaned = self._clean_llm_output(full_code)
                if not cleaned and full_code:
                    cleaned = full_code
                if not cleaned and current_code:
                    # LLM returned nothing useful, protect current_code
                    cleaned = current_code
                yield json.dumps({"type": "done", "content": cleaned})
                return
            except Exception as e:
                logger.warning("LLM streaming failed: {error}".format(error=e))
                # Failure protection: yield current_code if available
                if current_code:
                    yield json.dumps({
                        "type": "error",
                        "message": "LLM generation failed, keeping current code",
                        "content": current_code,
                    })
                    yield json.dumps({"type": "done", "content": current_code})
                    return

        # Fallback: built-in template or default page
        if not current_code:
            builtin = builtin_templates.match_builtin(prompt)
            if not builtin:
                builtin = builtin_templates.default_page(prompt)
            yield json.dumps({"type": "chunk", "content": builtin})
            yield json.dumps({"type": "done", "content": builtin})
        else:
            # Last resort: return current_code
            yield json.dumps({"type": "done", "content": current_code})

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
