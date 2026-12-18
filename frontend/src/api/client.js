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
    generatedCode: p.generated_code,
    htmlContent: p.html_content,
    status: p.status,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
  }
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

// ===== Chat API (SSE Streaming) =====
export const chatApi = {
  /**
   * Send a chat message and stream the response via SSE.
   * @param {string} prompt - User's prompt
   * @param {object} options - { onChunk, onCode, onComplete, onError, signal }
   * @returns {Promise<void>}
   */
  stream: async (prompt, options = {}) => {
    const { onChunk, onCode, onComplete, onError, signal } = options

    try {
      const res = await fetch(`${API_BASE}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, stream: true }),
        signal,
      })

      if (!res.ok) {
        throw new Error(`Chat request failed: ${res.status}`)
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let codeContent = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6)
            if (data === '[DONE]') {
              onComplete?.({ code: codeContent })
              return
            }
            try {
              const parsed = JSON.parse(data)

              // Backend SSE types: chunk, done, error, project
              if (parsed.type === 'chunk') {
                codeContent += parsed.content
                onCode?.(parsed.content, parsed)
                onChunk?.(parsed.content)
              } else if (parsed.type === 'done') {
                // Final complete code
                const finalCode = parsed.content || codeContent
                onComplete?.({ code: finalCode })
                return
              } else if (parsed.type === 'error') {
                onError?.(parsed.message || parsed.content || 'Unknown error')
                return
              } else if (parsed.type === 'project') {
                // Project info from backend - ignore, we handle projects ourselves
              } else if (parsed.type === 'text') {
                // Fallback for text-type chunks
                codeContent += parsed.content
                onChunk?.(parsed.content)
              }
            } catch {
              // If not JSON, treat as plain text chunk
              if (data.trim()) {
                onChunk?.(data)
              }
            }
          }
        }
      }

      onComplete?.({ code: codeContent })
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
