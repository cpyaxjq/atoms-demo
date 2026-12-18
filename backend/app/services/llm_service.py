"""LLM Service - OpenAI-compatible API integration with streaming support."""
import httpx
import json
import logging
from typing import AsyncGenerator
from app.config import settings

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """You are an expert web developer AI assistant. Your task is to generate complete, runnable, self-contained HTML applications based on user descriptions.

## Rules:
1. Output MUST be a single complete HTML file with embedded CSS and JavaScript
2. The HTML must be fully functional and runnable in any modern browser
3. Use modern, clean UI design with good UX
4. Use vanilla JavaScript (no external frameworks unless explicitly requested)
5. All styles should be in a <style> tag, all scripts in a <script> tag
6. Make the app responsive and visually appealing
7. Use CSS Grid or Flexbox for layout
8. Include smooth transitions and micro-interactions
9. If data persistence is needed, use localStorage
10. Add proper error handling and edge case handling
11. Use Chinese for UI text unless the user specifies otherwise
12. Make it look professional - use good color schemes, spacing, and typography

## Output Format:
Return ONLY the HTML code. No markdown, no explanation, no code fences.
Start with <!DOCTYPE html> and end with </html>.

## Quality Standards:
- The app should be immediately usable
- All buttons and interactions should work
- The design should be modern and polished
- Code should be clean and well-structured
- Add comments for complex logic sections
"""


class LLMService:
    """Service for interacting with LLM APIs (OpenAI-compatible)."""

    def __init__(self):
        self.base_url = settings.llm_api_base_url
        self.api_key = settings.llm_api_key
        self.model = settings.llm_model
        self.enabled = settings.llm_enabled

    def _get_headers(self) -> dict:
        return {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }

    def _get_payload(self, prompt: str, stream: bool = False) -> dict:
        messages = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ]
        return {
            "model": self.model,
            "messages": messages,
            "stream": stream,
            "temperature": 0.7,
            "max_tokens": 8192,
        }

    async def generate(self, prompt: str) -> str:
        """Non-streaming generation. Returns the full response text."""
        if not self.enabled:
            raise RuntimeError("LLM API is not configured")

        url = f"{self.base_url}/chat/completions"
        payload = self._get_payload(prompt, stream=False)

        async with httpx.AsyncClient(timeout=120.0) as client:
            try:
                resp = await client.post(url, headers=self._get_headers(), json=payload)
                resp.raise_for_status()
                data = resp.json()
                return data["choices"][0]["message"]["content"]
            except httpx.HTTPStatusError as e:
                logger.error(f"LLM API HTTP error: {e}")
                raise
            except Exception as e:
                logger.error(f"LLM API error: {e}")
                raise

    async def generate_stream(self, prompt: str) -> AsyncGenerator[str, None]:
        """Streaming generation. Yields content chunks as they arrive."""
        if not self.enabled:
            raise RuntimeError("LLM API is not configured")

        url = f"{self.base_url}/chat/completions"
        payload = self._get_payload(prompt, stream=True)

        async with httpx.AsyncClient(timeout=120.0) as client:
            try:
                async with client.stream(
                    "POST", url, headers=self._get_headers(), json=payload
                ) as resp:
                    resp.raise_for_status()
                    async for line in resp.aiter_lines():
                        if not line:
                            continue
                        if line.startswith("data: "):
                            data_str = line[6:]
                            if data_str.strip() == "[DONE]":
                                break
                            try:
                                data = json.loads(data_str)
                                delta = data.get("choices", [{}])[0].get("delta", {})
                                content = delta.get("content", "")
                                if content:
                                    yield content
                            except json.JSONDecodeError:
                                continue
            except Exception as e:
                logger.error(f"LLM streaming error: {e}")
                raise


llm_service = LLMService()
