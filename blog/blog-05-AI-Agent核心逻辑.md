# AI Agent 代码生成核心逻辑：LLM 集成与流式响应实战

> 本文是「Atoms-Demo 全栈实战」系列第五篇。深入剖析 AI 代码生成的核心引擎——从 Prompt 工程到 LLM API 流式调用，从输出清洗到模板降级，从 SSE 全链路到代码预览注入。

## 一、核心引擎架构

Atoms-Demo 的 AI 代码生成引擎由三个核心模块组成：

```
用户需求 (自然语言)
        ↓
┌───────────────────┐
│  CodeGenerator    │  代码生成引擎（调度核心）
│  1. 内置模板匹配   │  ← 快速路径（命中即返回）
│  2. LLM 调用      │  ← 慢速路径（AI 生成）
│  3. 降级兜底       │  ← 失败兜底（保证可用）
└───────┬───────────┘
        ↓
    生成代码 (HTML) → 输出清洗 → 预览包装
```

**三层降级策略**确保系统在任何情况下都能返回可用代码：内置模板 → LLM 生成 → 默认页面。

---

## 二、Prompt 工程：System Prompt 设计

### 2.1 系统提示词

```python
SYSTEM_PROMPT = """You are an expert web developer AI assistant.
Your task is to generate complete, runnable, self-contained HTML applications
based on user descriptions.

## Rules:
1. Output MUST be a single complete HTML file with embedded CSS and JavaScript
2. The HTML must be fully functional and runnable in any modern browser
3. Use modern, clean UI design with good UX
4. Use vanilla JavaScript (no external frameworks unless explicitly requested)
5. All styles in <style> tag, all scripts in <script> tag
6. Make the app responsive and visually appealing
7. Use CSS Grid or Flexbox for layout
8. Include smooth transitions and micro-interactions
9. If data persistence needed, use localStorage
10. Add proper error handling and edge case handling
11. Use Chinese for UI text unless user specifies otherwise
12. Make it look professional - good color schemes, spacing, typography

## Output Format:
Return ONLY the HTML code. No markdown, no explanation, no code fences.
Start with <!DOCTYPE html> and end with </html>.

## Quality Standards:
- The app should be immediately usable
- All buttons and interactions should work
- The design should be modern and polished
- Code should be clean and well-structured
"""
```

### 2.2 设计原则解析

| 原则 | 实现 | 为什么 |
|------|------|--------|
| **自包含** | 单 HTML 文件，内嵌 CSS/JS | iframe srcDoc 直接渲染 |
| **原生 JS** | 不用 React/Vue | LLM 生成 vanilla JS 更可靠 |
| **中文 UI** | 默认中文界面 | 面向中文用户 |
| **纯 HTML 输出** | 不用 markdown 包裹 | 简化输出解析 |
| **localStorage** | 浏览器存储持久化 | 预览即可用 |

### 2.3 为什么生成纯 HTML 而非 React

虽然前端使用 React，但 AI **生成**的代码使用纯 HTML/CSS/JS：

1. **可靠性**：LLM 生成纯 HTML 准确率远高于 JSX
2. **预览简单**：iframe srcDoc 直接渲染，无需 Babel 编译
3. **零依赖**：不需 CDN 加载 React 运行时
4. **安全隔离**：纯 HTML 在 sandbox iframe 中更可控

---

## 三、LLM 服务适配器

### 3.1 核心类设计

```python
class LLMService:
    def __init__(self):
        self.base_url = settings.llm_api_base_url
        self.api_key = settings.llm_api_key
        self.model = settings.llm_model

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
```

关键参数：`temperature: 0.7` 适度随机；`max_tokens: 8192` 足够完整 HTML；OpenAI 兼容格式通吃 GLM/DeepSeek。

### 3.2 流式生成（核心方法）

```python
async def generate_stream(self, prompt: str) -> AsyncGenerator[str, None]:
    """Streaming generation. Yields content chunks."""
    url = f"{self.base_url}/chat/completions"
    payload = self._get_payload(prompt, stream=True)

    async with httpx.AsyncClient(timeout=120.0) as client:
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
```

`httpx.AsyncClient` 的 `stream()` 确保连接正确释放，`aiter_lines()` 异步逐行迭代避免大响应内存问题。

---

## 四、代码生成引擎（CodeGenerator）

### 4.1 三层降级策略

```python
class CodeGenerator:
    async def generate(self, prompt: str) -> str:
        # 第一步：内置模板快速匹配
        builtin = builtin_templates.match_builtin(prompt)
        if builtin:
            return builtin

        # 第二步：LLM 生成
        if settings.llm_enabled:
            try:
                code = await llm_service.generate(prompt)
                cleaned = self._clean_llm_output(code)
                if cleaned:
                    return cleaned
            except Exception as e:
                logger.warning(f"LLM failed: {e}")

        # 第三步：默认页面兜底
        return builtin_templates.default_page(prompt)
```

**降级逻辑：** 内置模板（毫秒级）→ LLM 生成（秒级）→ 默认页面（保证有输出）。

### 4.2 流式生成

```python
async def generate_stream(self, prompt: str) -> AsyncGenerator[str, None]:
    # 内置模板：一次性返回
    builtin = builtin_templates.match_builtin(prompt)
    if builtin:
        yield json.dumps({"type": "chunk", "content": builtin})
        yield json.dumps({"type": "done", "content": builtin})
        return

    # LLM 流式生成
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
            logger.warning(f"LLM streaming failed: {e}")

    # 兜底
    default = builtin_templates.default_page(prompt)
    yield json.dumps({"type": "chunk", "content": default})
    yield json.dumps({"type": "done", "content": default})
```

SSE 消息类型：`chunk` = 增量内容，`done` = 生成完成。

### 4.3 输出清洗

LLM 有时忽略"不要 markdown"指令，返回带 ```html 包裹的代码：

```python
def _clean_llm_output(self, code: str) -> str:
    code = code.strip()
    # 去除 markdown 围栏
    if code.startswith("```html"):
        code = code[7:]
    elif code.startswith("```"):
        code = code[3:]
    if code.endswith("```"):
        code = code[:-3]
    code = code.strip()
    # 提取 <!DOCTYPE 到 </html>
    doctype_idx = code.lower().find("<!doctype")
    html_end_idx = code.lower().rfind("</html>")
    if doctype_idx != -1 and html_end_idx != -1:
        code = code[doctype_idx : html_end_idx + 7]
    return code
```

### 4.4 预览包装

```python
def wrap_preview(self, code: str, title: str = "Preview") -> str:
    if code.strip().lower().startswith("<!doctype html>"):
        return code  # 已是完整 HTML
    return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="UTF-8"><title>{title}</title></head>
<body>{code}</body></html>"""
```

---

## 五、SSE 全链路打通

### 5.1 数据流

```
用户输入 → fetch POST /api/chat → FastAPI StreamingResponse
→ _stream_generator → code_generator.generate_stream
→ llm_service.generate_stream → httpx.stream → GLM API
→ SSE chunks → yield → Nginx(禁缓冲) → 浏览器
→ ReadableStream 逐行读取 → onChunk → Zustand 更新
→ StreamingMessage 实时渲染(最新200字符)
→ onComplete → 保存项目 + 更新编辑器
```

### 5.2 Nginx 关键配置

```nginx
location /api/ {
    proxy_pass http://backend_upstream;
    proxy_buffering off;       # 禁用缓冲！
    proxy_cache off;
    proxy_http_version 1.1;
    chunked_transfer_encoding on;
}
```

后端同时设置 `X-Accel-Buffering: no` 响应头双重保险。

---

## 六、模板系统与降级

### 6.1 内置模板匹配

```python
BUILTIN_TEMPLATES = {
    "todo": {"keywords": ["待办", "todo", "任务清单"], "code": TODO_HTML},
    "calculator": {"keywords": ["计算器", "calculator"], "code": CALC_HTML},
    "landing": {"keywords": ["落地页", "landing", "首页"], "code": LANDING_HTML},
}

def match_builtin(prompt: str) -> Optional[str]:
    prompt_lower = prompt.lower()
    for template in BUILTIN_TEMPLATES.values():
        for keyword in template["keywords"]:
            if keyword in prompt_lower:
                return template["code"]
    return None
```

### 6.2 全链路降级

```
正常：内置模板 → LLM 流式 → 前端渲染
LLM 超时 → 后端返回默认页面 → 前端正常渲染
LLM 无效代码 → _clean_llm_output 清洗 → 提取有效 HTML
后端不可用 → 前端 generateFallbackCode() 本地生成
网络中断 → AbortController → 用户可重新发送
```

前端降级代码确保即使后端完全不可用也有输出：

```js
export function generateFallbackCode(prompt) {
  return `<!DOCTYPE html><html><head><title>${prompt}</title>
  <style>body{font-family:sans-serif;padding:40px}</style></head>
  <body><h1>${prompt}</h1><p>基于您的需求生成的基础页面。</p></body></html>`
}
```

---

## 七、总结

### 核心设计思想

1. **永远有输出**：三层降级确保系统永不空响应
2. **流式优先**：SSE 全链路让用户"看到 AI 在思考"
3. **Prompt 即架构**：每条规则对应一个工程决策
4. **纯 HTML 生成**：换取 AI 生成可靠性和预览简单性
5. **OpenAI 兼容**：一套适配器通吃 GLM/DeepSeek

### 技术栈一览

| 组件 | 技术 | 作用 |
|------|------|------|
| LLM 适配器 | httpx async | 流式调用 LLM API |
| 代码生成器 | async generator | 三层降级调度 |
| 输出清洗 | 正则提取 | 去 markdown fence |
| SSE 推送 | StreamingResponse | 流式响应 |
| 前端接收 | fetch + ReadableStream | SSE 客户端 |
| 模板系统 | 关键词匹配 + DB | 快速路径 |

---

> **系列导航**
>
> - [blog-01: 项目概述与架构设计](./blog-01-架构设计.md)
> - [blog-02: ECS 服务器环境搭建实战](./blog-02-ECS环境搭建实战.md)
> - [blog-03: 前端开发实战](./blog-03-前端开发实战.md)
> - [blog-04: 后端开发实战](./blog-04-后端开发实战.md)
> - [blog-05: AI Agent 核心逻辑](./blog-05-AI-Agent核心逻辑.md) ← 当前
