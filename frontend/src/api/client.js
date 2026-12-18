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
      model, projectId, messages,
    } = options

    try {
      const body = { prompt, stream: true }
      if (model) body.model = model
      if (projectId) body.project_id = projectId
      if (messages) body.messages = messages

      const res = await fetch(`${API_BASE}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      })

      if (!res.ok) {
        throw new Error(`Chat request failed: ${res.status}`)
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
                  })
                  return
                }

                case 'error': {
                  const errorMsg = parsed.message || parsed.content || parsed.error || 'Unknown error'
                  onError?.(errorMsg)
                  return
                }

                case 'project': {
                  projectInfo = parsed.project || parsed.data || parsed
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
      })
    } catch (err) {
      if (err.name === 'AbortError') {
        return
      }
      onError?.(err.message)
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
