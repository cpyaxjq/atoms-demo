import { create } from 'zustand'
import { nanoid } from 'nanoid'

export const useChatStore = create((set, get) => ({
  messages: [],
  isStreaming: false,
  streamContent: '',
  currentProjectId: null,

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
}))
