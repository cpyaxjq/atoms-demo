import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { History, RotateCcw, Clock, Code2, X, Check, ChevronRight } from 'lucide-react'
import { projectApi } from '../api/client'
import { useEditorStore } from '../store/editorStore'
import { useChatStore } from '../store/chatStore'

export default function VersionHistory({ projectId, onClose, onRestore }) {
  const [revisions, setRevisions] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [selectedRevision, setSelectedRevision] = useState(null)
  const [restoring, setRestoring] = useState(false)
  const [restoredId, setRestoredId] = useState(null)
  const { setFiles } = useEditorStore()

  useEffect(() => {
    if (!projectId) return
    let cancelled = false
    setLoading(true)
    setError(null)

    projectApi.getRevisions(projectId)
      .then((data) => {
        if (cancelled) return
        setRevisions(data)
        setLoading(false)
      })
      .catch((err) => {
        if (cancelled) return
        setError(err.message)
        setLoading(false)
      })

    return () => { cancelled = true }
  }, [projectId])

  const handleRestore = async (revision) => {
    setRestoring(true)
    setRestoredId(revision.id)
    try {
      // Load the revision code into the editor
      const code = revision.generatedCode || ''
      if (code) {
        setFiles([{ name: 'index.html', language: 'html', content: code }])
      }
      // Update chat store with revision info
      useChatStore.getState().addMessage({
        role: 'assistant',
        content: `已回退到版本 ${revision.version || revision.id}（${new Date(revision.createdAt).toLocaleString('zh-CN')}）`,
        generatedCode: code,
        generatedFiles: [{ name: 'index.html', language: 'html', content: code }],
      })
      onRestore?.(revision)
    } catch (err) {
      setError('回退失败: ' + err.message)
    } finally {
      setRestoring(false)
      setTimeout(() => setRestoredId(null), 2000)
    }
  }

  const formatTime = (ts) => {
    if (!ts) return ''
    const date = new Date(ts)
    const now = Date.now()
    const diff = now - date.getTime()
    if (diff < 60000) return '刚刚'
    if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`
    return date.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  }

  const getCodePreview = (code) => {
    if (!code) return '无代码内容'
    const lines = code.split('\n')
    return lines.slice(0, 3).join('\n') + (lines.length > 3 ? '\n...' : '')
  }

  return (
    <motion.div
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'spring', damping: 25, stiffness: 200 }}
      className="absolute right-0 top-0 bottom-0 w-80 bg-surface border-l border-border shadow-2xl z-30 flex flex-col"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border shrink-0">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-primary" />
          <h3 className="text-sm font-semibold text-content">版本历史</h3>
        </div>
        <button onClick={onClose} className="p-1.5 rounded-lg text-content-muted hover:bg-surface-hover hover:text-content transition-colors">
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-3">
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <div className="loading-dots"><span></span><span></span><span></span></div>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center h-full text-center px-4">
            <p className="text-sm text-red-500 mb-2">加载失败</p>
            <p className="text-xs text-content-muted">{error}</p>
          </div>
        ) : revisions.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center px-4">
            <History className="w-12 h-12 mb-3 opacity-20 text-content-muted" />
            <p className="text-sm text-content-muted">暂无历史版本</p>
            <p className="text-xs text-content-subtle mt-1">修改代码后将自动保存新版本</p>
          </div>
        ) : (
          <div className="space-y-2">
            <AnimatePresence>
              {revisions.map((rev, idx) => (
                <motion.div
                  key={rev.id || idx}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ delay: idx * 0.03 }}
                  className={`group relative rounded-xl border p-3 transition-all cursor-pointer ${
                    selectedRevision?.id === rev.id
                      ? 'border-primary bg-primary/5'
                      : 'border-border bg-surface-hover hover:border-border-hover'
                  } ${rev.isActive ? 'ring-1 ring-primary/30' : ''}`}
                  onClick={() => setSelectedRevision(rev)}
                >
                  {/* Version indicator */}
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <div className={`w-2 h-2 rounded-full ${rev.isActive ? 'bg-green-500' : 'bg-content-subtle'}`} />
                      <span className="text-xs font-medium text-content">
                        版本 {rev.version || revisions.length - idx}
                      </span>
                      {rev.isActive && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-green-500/10 text-green-500 font-medium">
                          当前
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-content-subtle flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatTime(rev.createdAt)}
                    </span>
                  </div>

                  {/* Prompt/message */}
                  {rev.prompt && (
                    <p className="text-xs text-content-muted mb-2 line-clamp-2">{rev.prompt}</p>
                  )}

                  {/* Code preview */}
                  <div className="bg-surface-active rounded-lg p-2 mb-2">
                    <pre className="text-[10px] text-content-subtle font-mono whitespace-pre-wrap break-all overflow-hidden max-h-12">
                      {getCodePreview(rev.generatedCode)}
                    </pre>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2">
                    <button
                      onClick={(e) => { e.stopPropagation(); handleRestore(rev) }}
                      disabled={restoring || rev.isActive}
                      className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium bg-surface-active text-content-muted hover:text-primary disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                    >
                      {restoredId === rev.id ? (
                        <><Check className="w-3 h-3 text-green-500" /> 已恢复</>
                      ) : restoring ? (
                        <><RotateCcw className="w-3 h-3 animate-spin" /> 恢复中...</>
                      ) : (
                        <><RotateCcw className="w-3 h-3" /> 回退到此版本</>
                      )}
                    </button>
                    <span className="text-xs text-content-subtle flex items-center gap-1 ml-auto">
                      <Code2 className="w-3 h-3" />
                      {rev.generatedCode ? `${Math.round(rev.generatedCode.length / 1024 * 10) / 10}KB` : '—'}
                    </span>
                  </div>

                  {/* Connector line */}
                  {idx < revisions.length - 1 && (
                    <div className="absolute left-5 -bottom-2 w-px h-2 bg-border" />
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* Footer */}
      {revisions.length > 0 && (
        <div className="px-4 py-2 border-t border-border shrink-0 text-center">
          <span className="text-xs text-content-subtle">共 {revisions.length} 个版本</span>
        </div>
      )}
    </motion.div>
  )
}
