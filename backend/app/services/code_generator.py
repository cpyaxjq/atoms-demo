"""Code Generator Engine - orchestrates LLM and built-in template fallback."""
import re
import json
import logging
import asyncio
from typing import AsyncGenerator, Optional
from app.services.llm_service import llm_service
from app.services import builtin_templates
from app.config import settings

logger = logging.getLogger(__name__)


class CodeGenerator:
    """Main code generation engine.

    Uses LLM API when configured, falls back to built-in template engine otherwise.
    """

    async def generate(self, prompt: str) -> str:
        """Generate HTML code from a natural language prompt.

        Tries LLM first, falls back to built-in templates.
        Returns complete HTML string.
        """
        # Try built-in match first (fast path)
        builtin = builtin_templates.match_builtin(prompt)
        if builtin:
            logger.info("Matched built-in template for prompt")
            # If LLM is also available, we still prefer built-in for exact matches
            # but LLM can be used for non-matching prompts
            return builtin

        # Try LLM if configured
        if settings.llm_enabled:
            try:
                code = await llm_service.generate(prompt)
                cleaned = self._clean_llm_output(code)
                if cleaned:
                    return cleaned
            except Exception as e:
                logger.warning(f"LLM generation failed, falling back to default: {e}")

        # Fallback: default page
        return builtin_templates.default_page(prompt)

    async def generate_stream(self, prompt: str) -> AsyncGenerator[str, None]:
        """Stream-generate HTML code from a prompt.

        Yields SSE-ready chunks. If using built-in templates, yields the
        full HTML in one chunk.
        """
        # Try built-in match first
        builtin = builtin_templates.match_builtin(prompt)
        if builtin:
            yield json.dumps({"type": "chunk", "content": builtin})
            yield json.dumps({"type": "done", "content": builtin})
            return

        # Try LLM streaming
        if settings.llm_enabled:
            full_code = ""
            try:
                async for chunk in llm_service.generate_stream(prompt):
                    full_code += chunk
                    yield json.dumps({"type": "chunk", "content": chunk})

                cleaned = self._clean_llm_output(full_code)
                yield json.dumps({"type": "done", "content": cleaned})
                return
            except Exception as e:
                logger.warning(f"LLM streaming failed, falling back: {e}")

        # Fallback: default page
        default = builtin_templates.default_page(prompt)
        yield json.dumps({"type": "chunk", "content": default})
        yield json.dumps({"type": "done", "content": default})

    def _clean_llm_output(self, code: str) -> str:
        """Extract HTML from LLM response, removing markdown fences etc."""
        if not code:
            return ""

        # Remove markdown code fences
        code = code.strip()
        if code.startswith("```html"):
            code = code[7:]
        elif code.startswith("```"):
            code = code[3:]
        if code.endswith("```"):
            code = code[:-3]
        code = code.strip()

        # Extract from <!DOCTYPE to </html>
        doctype_idx = code.lower().find("<!doctype")
        html_end_idx = code.lower().rfind("</html>")
        if doctype_idx != -1 and html_end_idx != -1:
            code = code[doctype_idx : html_end_idx + 7]

        return code

    def wrap_preview(self, code: str, title: str = "Preview") -> str:
        """Wrap generated code into a previewable HTML page.

        If the code is already a complete HTML document, return as-is.
        Otherwise, wrap it in a basic HTML structure.
        """
        if code.strip().lower().startswith("<!doctype html>"):
            return code

        return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{title}</title>
<style>
body{{margin:0;padding:0;font-family:sans-serif}}
</style>
</head>
<body>
{code}
</body>
</html>"""


code_generator = CodeGenerator()
