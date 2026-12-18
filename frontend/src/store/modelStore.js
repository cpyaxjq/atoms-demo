import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { modelApi } from '../api/client'

export const useModelStore = create(
  persist(
    (set, get) => ({
      models: [],
      selectedModel: null, // model id
      loading: false,
      error: null,

      fetchModels: async () => {
        set({ loading: true, error: null })
        try {
          const models = await modelApi.list()
          // Find default model
          const defaultModel = models.find((m) => m.isDefault)
          const currentSelected = get().selectedModel
          // Keep current selection if still valid, otherwise use default or first
          const validSelected = currentSelected && models.some((m) => m.id === currentSelected)
            ? currentSelected
            : defaultModel?.id || models[0]?.id || null
          set({ models, selectedModel: validSelected, loading: false })
        } catch (err) {
          // Fallback: provide default models if API not available
          const fallbackModels = [
            { id: 'deepseek-v4', name: 'deepseek-v4', label: 'DeepSeek V4', description: 'DeepSeek V4 - 高性能代码生成模型', provider: 'deepseek', isDefault: true },
            { id: 'glm-5', name: 'glm-5', label: 'GLM-5', description: 'GLM-5 - 通用大语言模型', provider: 'zhipu' },
            { id: 'openpangu-2', name: 'openpangu-2', label: 'OpenPangu 2', description: 'OpenPangu 2 - 华为盘古大模型', provider: 'huawei' },
          ]
          const currentSelected = get().selectedModel
          const validSelected = currentSelected && fallbackModels.some((m) => m.id === currentSelected)
            ? currentSelected
            : 'deepseek-v4'
          set({ models: fallbackModels, selectedModel: validSelected, loading: false, error: null })
        }
      },

      setSelectedModel: (modelId) => set({ selectedModel: modelId }),

      getSelectedModel: () => {
        const { models, selectedModel } = get()
        return models.find((m) => m.id === selectedModel) || null
      },

      getSelectedModelId: () => get().selectedModel,
    }),
    {
      name: 'atoms-selected-model',
      // Only persist selectedModel, not the full models list
      partialize: (state) => ({ selectedModel: state.selectedModel }),
    }
  )
)
