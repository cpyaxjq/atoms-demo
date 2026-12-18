"""LLM Service - OpenAI-compatible API integration with streaming support.

Key upgrades v2:
- thinking: disabled in request payload
- max_tokens >= 16384
- httpx timeout 300s
- Iterative modification support (current_code + history)
- History assistant messages truncated to 500 chars
- Failure protection: return current_code on LLM error
- Python 3.9 compatible (Optional/Union, no PEP604)
"""
import httpx
import json
import logging
from typing import AsyncGenerator, Optional, List, Dict, Any
from app.config import settings

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """You are an expert web developer AI assistant. Your task is to generate complete, runnable, self-contained HTML applications based on user descriptions.

## Critical Output Rules:
1. Output MUST be a single complete HTML file with embedded CSS and JavaScript
2. DO NOT wrap your output in markdown code fences (no ```html, no ```)
3. DO NOT include any explanation, commentary, or text before/after the HTML
4. Start with <!DOCTYPE html> and end with </html>
5. The HTML must be fully functional and runnable in any modern browser

## Design Rules:
1. Use modern, clean UI design with good UX
2. Use vanilla JavaScript (no external frameworks unless explicitly requested)
3. All styles should be in a <style> tag, all scripts in a <script> tag
4. Make the app responsive and visually appealing
5. Use CSS Grid or Flexbox for layout
6. Include smooth transitions and micro-interactions
7. If data persistence is needed, use localStorage
8. Add proper error handling and edge case handling
9. Use Chinese for UI text unless the user specifies otherwise
10. Make it look professional - use good color schemes, spacing, and typography

## Iterative Modification:
- If the user provides existing code and asks for changes, modify the existing code
- Keep the overall structure intact, only change/add what the user requests
- Preserve working functionality while adding/modifying requested features

## Quality Standards:
- The app should be immediately usable
- All buttons and interactions should work
- The design should be modern and polished
- Code should be clean and well-structured
- Add comments for complex logic sections
"""

# Max tokens for LLM generation
MAX_TOKENS = 16384

# HTTP timeout in seconds
HTTP_TIMEOUT = 300.0

# Truncation limit for assistant messages in history
HISTORY_ASSISTANT_TRUNCATE = 500


class LLMService:
    """Service for interacting with LLM APIs (OpenAI-compatible)."""

    def __init__(self):
        self.base_url = settings.llm_api_base_url
        self.api_key = settings.llm_api_key
        self.model = settings.llm_model
        self.enabled = settings.llm_enabled
        self.verify_ssl = settings.llm_verify_ssl

    def _get_headers(self) -> dict:
        return {
            "Authorization": "Bearer {key}".format(key=self.api_key),
            "Content-Type": "application/json",
        }

    def _build_messages(
        self,
        prompt: str,
        current_code: Optional[str] = None,
        history: Optional[List[Dict[str, str]]] = None,
    ) -> List[Dict[str, str]]:
        """Build the messages array for the LLM request.

        For iterative modification:
        - Include conversation history (assistant messages truncated to 500 chars)
        - Include current_code as context if provided
        - Append the new user prompt
        """
        messages = [{"role": "system", "content": SYSTEM_PROMPT}]

        # Add history with assistant truncation
        if history:
            for msg in history:
                role = msg.get("role", "user")
                content = msg.get("content", "")
                if role == "assistant" and len(content) > HISTORY_ASSISTANT_TRUNCATE:
                    content = content[:HISTORY_ASSISTANT_TRUNCATE] + "...[truncated]"
                messages.append({"role": role, "content": content})

        # If current_code is provided, include it in the user prompt for iterative modification
        user_content = prompt
        if current_code:
            user_content = (
                "Here is the current HTML code. Please modify it according to my request below.\n\n"
                "## Current Code:\n```html\n{code}\n```\n\n"
                "## Modification Request:\n{prompt}\n\n"
                "Please output the COMPLETE modified HTML file."
            ).format(code=current_code, prompt=prompt)

        messages.append({"role": "user", "content": user_content})
        return messages

    def _get_payload(
        self,
        prompt: str,
        stream: bool = False,
        current_code: Optional[str] = None,
        history: Optional[List[Dict[str, str]]] = None,
        model: Optional[str] = None,
    ) -> dict:
        messages = self._build_messages(prompt, current_code=current_code, history=history)
        payload = {
            "model": model or self.model,
            "messages": messages,
            "stream": stream,
            "temperature": 0.7,
            "max_tokens": MAX_TOKENS,
            # Disable thinking mode for faster, direct output
            "thinking": {"type": "disabled"},
        }
        return payload

    async def generate(
        self,
        prompt: str,
        current_code: Optional[str] = None,
        history: Optional[List[Dict[str, str]]] = None,
        model: Optional[str] = None,
    ) -> str:
        """Non-streaming generation. Returns the full response text.

        Args:
            prompt: User's natural language prompt
            current_code: Existing HTML code for iterative modification (optional)
            history: Conversation history list of {role, content} dicts (optional)
            model: Override model name (optional)

        Returns:
            Full response text from the LLM
        """
        if not self.enabled:
            raise RuntimeError("LLM API is not configured")

        url = "{base}/chat/completions".format(base=self.base_url)
        payload = self._get_payload(prompt, stream=False, current_code=current_code, history=history, model=model)

        async with httpx.AsyncClient(timeout=HTTP_TIMEOUT, verify=self.verify_ssl) as client:
            try:
                resp = await client.post(url, headers=self._get_headers(), json=payload)
                resp.raise_for_status()
                data = resp.json()
                return data["choices"][0]["message"]["content"]
            except httpx.HTTPStatusError as e:
                logger.error("LLM API HTTP error: {error}".format(error=e))
                raise
            except Exception as e:
                logger.error("LLM API error: {error}".format(error=e))
                raise

    async def generate_stream(
        self,
        prompt: str,
        current_code: Optional[str] = None,
        history: Optional[List[Dict[str, str]]] = None,
        model: Optional[str] = None,
    ) -> AsyncGenerator[str, None]:
        """Streaming generation. Yields content chunks as they arrive.

        Args:
            prompt: User's natural language prompt
            current_code: Existing HTML code for iterative modification (optional)
            history: Conversation history list of {role, content} dicts (optional)
            model: Override model name (optional)
        """
        if not self.enabled:
            raise RuntimeError("LLM API is not configured")

        url = "{base}/chat/completions".format(base=self.base_url)
        payload = self._get_payload(prompt, stream=True, current_code=current_code, history=history, model=model)

        async with httpx.AsyncClient(timeout=HTTP_TIMEOUT, verify=self.verify_ssl) as client:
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
                logger.error("LLM streaming error: {error}".format(error=e))
                raise


llm_service = LLMService()
