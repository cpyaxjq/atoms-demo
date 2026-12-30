const API_BASE = '/api'

// ===== Project API =====
// Maps between frontend field names and backend schema
function toBackendProject(p) {
  return {
    title: p.name || p.title || 'Untitled',
    description: p.description || '',
    prompt: p.prompt || '',
    generated_code: p.generatedCode || p.generated_code || '',
    html_content: p.htmlContent || p.html_content || '',
    status: p.status || 'draft',
  }
}

function fromBackendProject(p) {
  return {
    id: p.id,
    name: p.title,
    title: p.title,
    description: p.description,
    prompt: p.prompt,
    generatedCode: p.generated_code || p.code || p.html_content || '',
    htmlContent: p.html_content || p.generated_code || p.code || '',
    status: p.status,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
    // Conversation history if present (for session recovery)
    messages: p.messages || p.chat_history || null,
  }
}

// ===== File Language Helper =====
// Infer Monaco language from a file path/extension
export function guessLanguageFromPath(name = '') {
  const ext = String(name).split('.').pop().toLowerCase()
  const map = {
    html: 'html', htm: 'html', css: 'css', js: 'javascript', mjs: 'javascript',
    jsx: 'javascript', ts: 'typescript', tsx: 'typescript', json: 'json',
    md: 'markdown', markdown: 'markdown', py: 'python', svg: 'xml', xml: 'xml',
    txt: 'plaintext', yml: 'yaml', yaml: 'yaml', sh: 'shell', sql: 'sql',
  }
  return map[ext] || 'plaintext'
}

// ===== HTML Validation Helper =====
// Checks if a string looks like valid HTML content
export function isValidHtml(content) {
  if (!content || typeof content !== 'string') return false
  const trimmed = content.trim()
  if (trimmed.length < 20) return false
  // Must contain html tag or DOCTYPE or at least a body/div tag
  const lower = trimmed.toLowerCase()
  return lower.includes('<!doctype html') ||
         lower.includes('<html') ||
         (lower.includes('<body') && lower.includes('</body>')) ||
         (lower.includes('<div') && trimmed.length > 100)
}

// Extract HTML code from various backend field names
function extractCodeFromEvent(parsed) {
  return parsed.code ||
         parsed.content ||
         parsed.html_content ||
         parsed.htmlContent ||
         parsed.generated_code ||
         parsed.generatedCode ||
         parsed.html ||
         ''
}

export const projectApi = {
  list: async () => {
    const res = await fetch(`${API_BASE}/projects`)
    if (!res.ok) throw new Error(`Failed to fetch projects: ${res.status}`)
    const data = await res.json()
    return data.map(fromBackendProject)
  },

  get: async (id) => {
    const res = await fetch(`${API_BASE}/projects/${id}`)
    if (!res.ok) throw new Error(`Failed to fetch project: ${res.status}`)
    return fromBackendProject(await res.json())
  },

  create: async (project) => {
    const res = await fetch(`${API_BASE}/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(toBackendProject(project)),
    })
    if (!res.ok) throw new Error(`Failed to create project: ${res.status}`)
    return fromBackendProject(await res.json())
  },

  update: async (id, updates) => {
    const res = await fetch(`${API_BASE}/projects/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(toBackendProject(updates)),
    })
    if (!res.ok) throw new Error(`Failed to update project: ${res.status}`)
    return fromBackendProject(await res.json())
  },

  delete: async (id) => {
    const res = await fetch(`${API_BASE}/projects/${id}`, {
      method: 'DELETE',
    })
    if (!res.ok) throw new Error(`Failed to delete project: ${res.status}`)
    return res.json()
  },

  // ===== Revisions (Version History) =====
  getRevisions: async (id) => {
    const res = await fetch(`${API_BASE}/projects/${id}/revisions`)
    if (!res.ok) throw new Error(`Failed to fetch revisions: ${res.status}`)
    const data = await res.json()
    // Normalize revision objects
    return (data.revisions || data || []).map((r) => ({
      id: r.id || r.revision_id,
      revisionId: r.revision_id || r.id,
      createdAt: r.created_at || r.createdAt,
      prompt: r.prompt || '',
      generatedCode: r.generated_code || r.generatedCode || r.code || '',
      message: r.message || r.prompt || '',
      version: r.version || r.revision_id,
      isActive: r.is_active || false,
    }))
  },

  // ===== Share HTML =====
  getHtml: async (id) => {
    const res = await fetch(`${API_BASE}/projects/${id}/html`)
    if (!res.ok) throw new Error(`Failed to fetch HTML: ${res.status}`)
    // Response could be JSON wrapper or raw HTML
    const contentType = res.headers.get('content-type') || ''
    if (contentType.includes('application/json')) {
      const data = await res.json()
      return data.html || data.html_content || data.content || ''
    }
    return await res.text()
  },

  // ===== Project Files (File Tree) =====
  // GET /api/projects/{id}/files -> [{path, language, size}]
  listFiles: async (id) => {
    const res = await fetch(`${API_BASE}/projects/${id}/files`)
    if (!res.ok) throw new Error(`Failed to fetch files: ${res.status}`)
    const data = await res.json()
    const arr = Array.isArray(data) ? data : (data.files || [])
    return arr.map((f) => {
      if (typeof f === 'string') {
        return { path: f, language: guessLanguageFromPath(f), size: null }
      }
      const path = f.path || f.name || ''
      return {
        path,
        language: f.language || guessLanguageFromPath(path),
        size: typeof f.size === 'number' ? f.size : null,
      }
    }).filter((f) => !!f.path)
  },

  // GET /api/projects/{id}/files/content?path= -> {path, content}
  getFileContent: async (id, path) => {
    const res = await fetch(`${API_BASE}/projects/${id}/files/content?path=${encodeURIComponent(path)}`)
    if (!res.ok) throw new Error(`Failed to fetch file content: ${res.status}`)
    const contentType = res.headers.get('content-type') || ''
    if (contentType.includes('application/json')) {
      const data = await res.json()
      return { path: data.path || path, content: data.content ?? data.text ?? '' }
    }
    return { path, content: await res.text() }
  },
}

// ===== Preview API =====
export const previewApi = {
  generate: async (code) => {
    const res = await fetch(`${API_BASE}/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    })
    if (!res.ok) throw new Error(`Failed to generate preview: ${res.status}`)
    return res.json()
  },
}

// ===== Model API =====
export const modelApi = {
  list: async () => {
    const res = await fetch(`${API_BASE}/models`)
    if (!res.ok) throw new Error(`Failed to fetch models: ${res.status}`)
    const data = await res.json()
    // Normalize model objects
    return (data.models || data || []).map((m) => ({
      id: m.id || m.model_id || m.name,
      name: m.name || m.id || m.model_id,
      label: m.label || m.name || m.id,
      description: m.description || '',
      provider: m.provider || '',
      contextLength: m.context_length || m.contextLength || null,
      isDefault: m.is_default || m.default || false,
    }))
  },
}

// ===== Chat API (SSE Streaming) =====
// Adapted for new backend SSE format:
// Event types: text (reasoning/text chunks), think (thinking tokens),
//              code (code generation), done (completion), error, project
export const chatApi = {
  /**
   * Send a chat message and stream the response via SSE.
   * @param {string} prompt - User's prompt
   * @param {object} options - {
   *   onChunk, onCode, onThink, onText, onComplete, onError, signal,
   *   model, projectId, messages
   * }
   * @returns {Promise<void>}
   */
  stream: async (prompt, options = {}) => {
    const {
      onChunk, onCode, onThink, onText, onComplete, onError, signal,
      model, projectId, messages, currentCode,
      onVerifying, onVerifyProgress, onVerificationResult,
    } = options

    try {
      const body = { prompt, stream: true, verify: true }
      if (model) body.model = model
      if (projectId) body.project_id = projectId
      if (messages) body.messages = messages
      if (currentCode) body.current_code = currentCode

      const res = await fetch(`${API_BASE}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      })

      if (!res.ok) {
        // 提供 HTTP 状态码的友好错误信息
        const statusMsgs = {
          429: '请求过于频繁，请稍后再试',
          500: '服务器内部错误',
          502: '网关错误，服务暂时不可用',
          503: '服务暂时不可用，请稍后再试',
          504: '网关超时',
        }
        throw new Error(statusMsgs[res.status] || `Chat request failed: ${res.status}`)
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let codeContent = ''
      let textContent = ''
      let thinkContent = ''
      let projectInfo = null

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        // SSE spec uses CRLF line endings; normalize before splitting so a
        // trailing '\r' doesn't break JSON.parse and misroute code/text.
        buffer = buffer.replace(/\r\n/g, '\n')
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          // SSE format: "data: {...}" or "event: type\ndata: {...}"
          if (line.startsWith('data: ')) {
            const data = line.slice(6)
            if (data === '[DONE]') {
              onComplete?.({
                code: codeContent,
                text: textContent,
                think: thinkContent,
                project: projectInfo,
                raw: null,
              })
              return
            }
            try {
              const parsed = JSON.parse(data)

              // New SSE event types from backend:
              // type: "text"     — visible text/reasoning chunk
              // type: "think"    — thinking/reasoning token (hidden from user)
              // type: "code"     — code generation chunk
              // type: "code_start" — code block started
              // type: "code_end"  — code block ended
              // type: "done"     — generation complete
              // type: "error"    — error occurred
              // type: "project"  — project metadata
              // Legacy types: "chunk" (backward compat)

              const eventType = parsed.type || parsed.event || 'chunk'

              switch (eventType) {
                case 'text': {
                  // Text chunk — visible reasoning/explanation, NOT code
                  const content = parsed.content || parsed.text || parsed.delta || ''
                  if (content) {
                    textContent += content
                    onText?.(content, parsed)
                  }
                  break
                }

                case 'think':
                case 'thinking': {
                  const content = parsed.content || parsed.text || parsed.delta || ''
                  if (content) {
                    thinkContent += content
                    onThink?.(content, parsed)
                  }
                  break
                }

                case 'code':
                case 'code_start':
                case 'code_end':
                case 'chunk': {
                  // Code chunk — actual HTML/code content
                  // For 'chunk' (legacy), also try extracting from code-specific fields
                  const content = parsed.content || parsed.code || parsed.delta ||
                                  parsed.html_content || parsed.generated_code || ''
                  if (content) {
                    codeContent += content
                    // Call both onCode and onChunk so streaming preview updates
                    onCode?.(content, parsed)
                    onChunk?.(content)
                  }
                  break
                }

                case 'done': {
                  // Final completion — extract code from all possible field names
                  const finalCode = extractCodeFromEvent(parsed) || codeContent
                  const finalText = parsed.text || parsed.message || textContent
                  onComplete?.({
                    code: finalCode,
                    text: finalText,
                    think: thinkContent,
                    project: parsed.project || parsed.project_id || projectInfo,
                    // 透传原始事件，供上层识别显式降级/来源标记（degraded / source）
                    raw: parsed,
                  })
                  return
                }

                case 'error': {
                  const errorMsg = parsed.message || parsed.content || parsed.error || 'Unknown error'
                  // 透传原始事件：后端可能在 error 事件里附带 code / source / project_id
                  onError?.(errorMsg, parsed)
                  return
                }

                case 'project': {
                  projectInfo = parsed.project || parsed.data || parsed
                  break
                }

                case 'verifying': {
                  onVerifying?.(parsed)
                  break
                }

                case 'verify_progress': {
                  onVerifyProgress?.(parsed.scenario || parsed.name, parsed.passed, parsed.message, parsed)
                  break
                }

                case 'verification_result': {
                  onVerificationResult?.(parsed.verification || parsed.result || parsed, parsed)
                  break
                }

                default: {
                  // Unknown type — try to handle gracefully
                  // Check if content looks like code (contains HTML tags)
                  const content = parsed.content || parsed.code || parsed.text || parsed.delta || ''
                  if (content) {
                    const lower = content.toLowerCase()
                    if (lower.includes('<') && (lower.includes('html') || lower.includes('div') || lower.includes('<style') || lower.includes('<script'))) {
                      codeContent += content
                      onCode?.(content, parsed)
                      onChunk?.(content)
                    } else {
                      textContent += content
                      onText?.(content, parsed)
                    }
                  }
                  break
                }
              }
            } catch {
              // If not JSON, treat as plain text chunk
              if (data.trim()) {
                // Check if it looks like HTML
                const lower = data.toLowerCase()
                if (lower.includes('<') && (lower.includes('html') || lower.includes('div') || lower.includes('<style') || lower.includes('<script'))) {
                  codeContent += data
                  onCode?.(data)
                  onChunk?.(data)
                } else {
                  textContent += data
                  onText?.(data)
                }
              }
            }
          }
        }
      }

      // Stream ended without explicit done event
      // Try to determine final code: prefer codeContent, but if empty, check textContent for HTML
      let finalCode = codeContent
      if (!finalCode && textContent && isValidHtml(textContent)) {
        finalCode = textContent
      }
      onComplete?.({
        code: finalCode,
        text: textContent,
        think: thinkContent,
        project: projectInfo,
        raw: null,
      })
    } catch (err) {
      if (err.name === 'AbortError') {
        return
      }
      onError?.(err.message, null)
    }
  },
}

// ===== Template API =====
export const templateApi = {
  list: async () => {
    const res = await fetch(`${API_BASE}/templates`)
    if (!res.ok) throw new Error(`Failed to fetch templates: ${res.status}`)
    return res.json()
  },
}
