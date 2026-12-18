import React, { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronDown, Cpu, Check, RefreshCw } from 'lucide-react'
import { useModelStore } from '../store/modelStore'

export default function ModelSelector({ compact = false }) {
  const { models, selectedModel, loading, fetchModels, setSelectedModel } = useModelStore()
  const [open, setOpen] = useState(false)
  const dropdownRef = useRef(null)

  useEffect(() => {
    if (models.length === 0) {
      fetchModels()
    }
  }, [models.length, fetchModels])

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const currentModel = models.find((m) => m.id === selectedModel)

  const handleRefresh = (e) => {
    e.stopPropagation()
    fetchModels()
  }

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setOpen(!open)}
        className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium bg-surface-hover hover:bg-surface-active text-content border border-border hover:border-border-hover transition-all focus-ring ${compact ? 'max-w-[160px]' : ''}`}
      >
        <Cpu className="w-3.5 h-3.5 text-primary shrink-0" />
        <span className="truncate">{currentModel?.label || currentModel?.name || '选择模型'}</span>
        {loading && <RefreshCw className="w-3 h-3 animate-spin text-content-muted shrink-0" />}
        {!loading && <ChevronDown className={`w-3.5 h-3.5 text-content-muted shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />}
      </button>

      <AnimatePresence>
        {open && !loading && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.96 }}
            transition={{ duration: 0.15 }}
            className="absolute top-full left-0 mt-1 min-w-[240px] max-w-[320px] bg-surface rounded-xl border border-border shadow-xl z-50 overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-3 py-2 border-b border-border bg-surface-hover">
              <span className="text-xs font-semibold text-content-muted uppercase tracking-wider">选择模型</span>
              <button onClick={handleRefresh} className="p-1 rounded text-content-subtle hover:text-content hover:bg-surface-active transition-colors">
                <RefreshCw className="w-3 h-3" />
              </button>
            </div>

            {/* Model list */}
            <div className="max-h-64 overflow-y-auto py-1">
              {models.length === 0 ? (
                <div className="px-3 py-4 text-center text-sm text-content-muted">
                  暂无可用模型
                </div>
              ) : (
                models.map((model) => (
                  <button
                    key={model.id}
                    onClick={() => { setSelectedModel(model.id); setOpen(false) }}
                    className={`w-full flex items-start gap-2 px-3 py-2 text-left transition-colors ${
                      selectedModel === model.id
                        ? 'bg-surface-active text-primary'
                        : 'text-content hover:bg-surface-hover'
                    }`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium truncate">{model.label || model.name}</span>
                        {model.isDefault && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary font-medium shrink-0">默认</span>
                        )}
                      </div>
                      {model.description && (
                        <p className="text-xs text-content-subtle mt-0.5 truncate">{model.description}</p>
                      )}
                      {model.provider && (
                        <p className="text-[10px] text-content-subtle mt-0.5">{model.provider}</p>
                      )}
                    </div>
                    {selectedModel === model.id && (
                      <Check className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    )}
                  </button>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
