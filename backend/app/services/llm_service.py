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

# Fallback defaults; prefer the values in settings (see app/config.py)
MAX_TOKENS = 16384

# HTTP timeout in seconds
HTTP_TIMEOUT = 300.0

# Truncation limit for assistant messages in history
HISTORY_ASSISTANT_TRUNCATE = 500


class LLMService:
    """Service for interacting with LLM APIs (OpenAI-compatible)."""

    def __init__(self):
        # Normalize base URL: strip trailing slashes so "{base}/chat/completions"
        # never becomes "//chat/completions". The gateway base is expected to end
        # with "/v1" (e.g. https://vista.techstar.com.cn:30096/v1), producing the
        # final endpoint ".../v1/chat/completions".
        self.base_url = (settings.llm_api_base_url or "").rstrip("/")
        self.api_key = settings.llm_api_key
        self.model = settings.llm_model
        self.enabled = settings.llm_enabled
        self.verify_ssl = settings.llm_verify_ssl
        self.max_tokens = getattr(settings, "llm_max_tokens", MAX_TOKENS)
        self.timeout = getattr(settings, "llm_timeout", HTTP_TIMEOUT)
        self.thinking_disabled = getattr(settings, "llm_thinking_disabled", True)
        # Reusable httpx client with connection pooling — avoids creating a
        # new TCP connection + TLS handshake for every LLM request.
        self._client: Optional[httpx.AsyncClient] = None
        if self.enabled and not self.base_url.endswith("/v1"):
            logger.warning(
                "LLM base URL '%s' does not end with '/v1'; final endpoint will be '%s/chat/completions'. "
                "Verify LLM_API_BASE_URL includes the /v1 suffix.",
                self.base_url, self.base_url,
            )

    @property
    async def client(self) -> httpx.AsyncClient:
        """Lazily create and reuse a persistent httpx AsyncClient."""
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(
                timeout=self.timeout,
                verify=self.verify_ssl,
                limits=httpx.Limits(
                    max_connections=10,
                    max_keepalive_connections=5,
                    keepalive_expiry=30.0,
                ),
            )
        return self._client

    async def close(self):
        """Close the persistent HTTP client (call on app shutdown)."""
        if self._client and not self._client.is_closed:
            await self._client.aclose()
            self._client = None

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
            "max_tokens": self.max_tokens,
        }
        # Disable thinking mode for faster, direct output. Some OpenAI-compatible
        # gateways reject unknown fields (HTTP 400), so this is toggleable via
        # LLM_THINKING_DISABLED env var (config: llm_thinking_disabled).
        if self.thinking_disabled:
            payload["thinking"] = {"type": "disabled"}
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
        logger.info(
            "LLM request (non-stream): url=%s model=%s max_tokens=%s timeout=%s thinking_disabled=%s",
            url, payload["model"], self.max_tokens, self.timeout, self.thinking_disabled,
        )

        client = await self.client
        try:
            resp = await client.post(url, headers=self._get_headers(), json=payload)
            resp.raise_for_status()
            data = resp.json()
            choices = data.get("choices") or []
            if not choices:
                raise RuntimeError("LLM 响应缺少 choices（网关返回空结果）")
            message = choices[0].get("message") or {}
            return message.get("content") or ""
        except httpx.HTTPStatusError as e:
            body = ""
            try:
                body = e.response.text[:500]
            except Exception:
                pass
            logger.error("LLM API HTTP error: %s | status=%s | body=%s", e, getattr(e.response, "status_code", None), body)
            raise
        except Exception as e:
            logger.error("LLM API error: %s", e, exc_info=True)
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
        logger.info(
            "LLM request (stream): url=%s model=%s max_tokens=%s timeout=%s thinking_disabled=%s history_len=%s has_current_code=%s",
            url, payload["model"], self.max_tokens, self.timeout, self.thinking_disabled,
            len(history or []), bool(current_code),
        )

        chunk_count = 0
        total_chars = 0
        client = await self.client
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
                            # Fatal bug fix: the gateway emits a final usage /
                            # keep-alive chunk with "choices": [] (key present,
                            # empty list). `data.get("choices", [{}])[0]` does NOT
                            # apply the default when the key exists -> `[][0]`
                            # raises IndexError, which previously aborted the whole
                            # stream and fell back to a placeholder page, discarding
                            # the already-streamed real content. Use `or []` and skip.
                            choices = data.get("choices") or []
                            if not choices:
                                continue
                            delta = choices[0].get("delta") or {}
                            content = delta.get("content") or ""
                            reasoning = delta.get("reasoning_content") or ""
                            if reasoning:
                                # Stream reasoning content as think events
                                yield ("think", reasoning)
                            if content:
                                chunk_count += 1
                                total_chars += len(content)
                                yield ("content", content)
                        except (json.JSONDecodeError, IndexError, KeyError, TypeError):
                            continue
            if chunk_count == 0:
                # Empty stream is a real failure — surface it instead of
                # silently falling back to a placeholder page.
                logger.error(
                    "LLM stream returned no content chunks (model=%s). "
                    "Possible causes: thinking mode not disabled, max_tokens too small, "
                    "or gateway rejected the request silently.",
                    payload["model"],
                )
                raise RuntimeError(
                    "LLM 返回了空内容（0 个 chunk）。可能是模型 thinking 未关闭、max_tokens 过小或网关异常。"
                )
            logger.info("LLM stream finished: chunks=%s chars=%s", chunk_count, total_chars)
        except httpx.HTTPStatusError as e:
            body = ""
            try:
                body = e.response.text[:500]
            except Exception:
                pass
            logger.error("LLM streaming HTTP error: %s | status=%s | body=%s", e, getattr(e.response, "status_code", None), body)
            raise
        except Exception as e:
            logger.error("LLM streaming error: %s", e, exc_info=True)
            raise


llm_service = LLMService()
