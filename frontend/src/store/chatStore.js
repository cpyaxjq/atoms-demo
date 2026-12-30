import { create } from 'zustand'
import { nanoid } from 'nanoid'

export const useChatStore = create((set, get) => ({
  messages: [],
  isStreaming: false,
  streamContent: '',
  currentProjectId: null,
  // Mutable ref holder for the in-flight AbortController. ChatArea registers
  // the controller it creates here; App / project switching can then abort
  // the stream from anywhere (no React context plumbing).
  abortController: null,
  setAbortController: (ctrl) => set({ abortController: ctrl }),
  abortStream: () => {
    const ctrl = get().abortController
    if (ctrl) {
      try { ctrl.abort() } catch { /* already stopped */ }
      set({ abortController: null })
    }
    set({ isStreaming: false, streamContent: '' })
  },

  addMessage: (message) => {
    const msg = {
      id: nanoid(),
      role: 'user',
      content: '',
      timestamp: Date.now(),
      ...message,
    }
    set((state) => ({ messages: [...state.messages, msg] }))
    return msg.id
  },

  updateMessage: (id, updates) => {
    set((state) => ({
      messages: state.messages.map((m) =>
        m.id === id ? { ...m, ...updates } : m
      ),
    }))
  },

  removeMessage: (id) => {
    set((state) => ({
      messages: state.messages.filter((m) => m.id !== id),
    }))
  },

  clearMessages: () => set({ messages: [] }),

  setStreaming: (isStreaming) => set({ isStreaming }),
  setStreamContent: (streamContent) => set({ streamContent }),
  appendStreamContent: (chunk) =>
    set((state) => ({ streamContent: state.streamContent + chunk })),

  setCurrentProjectId: (currentProjectId) => set({ currentProjectId }),

  // Load messages from a project's chat history (for session recovery)
  loadFromProject: (project) => {
    const messages = project.messages || project.chat_history || []
    if (messages.length > 0) {
      // Normalize message format
      const normalizedMessages = messages.map((m) => ({
        id: m.id || nanoid(),
        role: m.role || 'user',
        content: m.content || m.text || '',
        generatedCode: m.generatedCode || m.generated_code || m.code || null,
        generatedFiles: m.generatedFiles || m.files || null,
        timestamp: m.timestamp || Date.now(),
      }))
      set({ messages: normalizedMessages, currentProjectId: project.id || null })
    } else if (project.prompt && project.generatedCode) {
      // Reconstruct a minimal conversation from project data
      set({
        messages: [
          { id: nanoid(), role: 'user', content: project.prompt, timestamp: Date.now() },
          {
            id: nanoid(),
            role: 'assistant',
            content: `已加载项目「${project.name || project.title}」\n\n代码已恢复，你可以在编辑区和预览区查看。`,
            generatedCode: project.generatedCode,
            generatedFiles: [{ name: 'index.html', language: 'html', content: project.generatedCode }],
            timestamp: Date.now() + 1,
          },
        ],
        currentProjectId: project.id || null,
      })
    } else {
      set({ currentProjectId: project.id || null })
    }
  },

  // Get the latest generated code from messages
  getLatestCode: () => {
    const messages = get().messages
    for (let i = messages.length - 1; i >= 0; i--) {
      const msg = messages[i]
      if (msg.role === 'assistant' && msg.generatedCode) {
        return msg.generatedCode
      }
    }
    return null
  },

  // Get all messages as a plain array (for sending to backend)
  getMessagesForApi: () => {
    return get().messages.map((m) => ({
      role: m.role,
      content: m.content,
    }))
  },
}))
