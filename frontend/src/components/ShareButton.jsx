import React, { useState, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Share2, Copy, Check, ExternalLink, Loader2, X, Link2 } from 'lucide-react'
import { projectApi } from '../api/client'

export default function ShareButton({ projectId, compact = false }) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [shareUrl, setShareUrl] = useState('')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState(null)
  const [mode, setMode] = useState('link') // 'link' or 'blob'

  const handleGenerateShare = useCallback(async () => {
    if (!projectId) return
    setLoading(true)
    setError(null)
    setCopied(false)
    setShareUrl('')

    try {
      // Fetch HTML content from API
      const html = await projectApi.getHtml(projectId)

      if (mode === 'blob') {
        // Generate a blob URL for immediate sharing
        const blob = new Blob([html], { type: 'text/html' })
        const url = URL.createObjectURL(blob)
        setShareUrl(url)
      } else {
        // Generate API-based share URL
        // The backend serves HTML at GET /api/projects/{id}/html
        const baseUrl = window.location.origin
        const url = `${baseUrl}/api/projects/${projectId}/html`
        setShareUrl(url)
      }
    } catch (err) {
      setError(err.message || '生成分享链接失败')
    } finally {
      setLoading(false)
    }
  }, [projectId, mode])

  const handleCopy = useCallback(async () => {
    if (!shareUrl) return
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Fallback: use a temporary input
      const input = document.createElement('input')
      input.value = shareUrl
      document.body.appendChild(input)
      input.select()
      document.execCommand('copy')
      document.body.removeChild(input)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }, [shareUrl])

  const handleOpen = useCallback(() => {
    if (shareUrl) window.open(shareUrl, '_blank', 'noopener,noreferrer')
  }, [shareUrl])

  const handleOpenPanel = () => {
    setOpen(true)
    if (!shareUrl && !loading) {
      // Auto-generate on first open
      setTimeout(() => handleGenerateShare(), 100)
    }
  }

  if (compact) {
    return (
      <>
        <button
          onClick={handleOpenPanel}
          disabled={!projectId}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-content-muted hover:text-primary hover:bg-surface-hover transition-all disabled:opacity-30 disabled:cursor-not-allowed focus-ring"
          title="分享项目"
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>分享</span>
        </button>
        <AnimatePresence>
          {open && (
            <ShareModal
              loading={loading}
              shareUrl={shareUrl}
              copied={copied}
              error={error}
              mode={mode}
              setMode={setMode}
              onGenerate={handleGenerateShare}
              onCopy={handleCopy}
              onOpen={handleOpen}
              onClose={() => setOpen(false)}
            />
          )}
        </AnimatePresence>
      </>
    )
  }

  return (
    <>
      <button
        onClick={handleOpenPanel}
        disabled={!projectId}
        className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium text-content-muted hover:text-primary hover:bg-surface-hover transition-all disabled:opacity-30 disabled:cursor-not-allowed focus-ring border border-border"
      >
        <Share2 className="w-4 h-4" />
        <span>分享链接</span>
      </button>
      <AnimatePresence>
        {open && (
          <ShareModal
            loading={loading}
            shareUrl={shareUrl}
            copied={copied}
            error={error}
            mode={mode}
            setMode={setMode}
            onGenerate={handleGenerateShare}
            onCopy={handleCopy}
            onOpen={handleOpen}
            onClose={() => setOpen(false)}
          />
        )}
      </AnimatePresence>
    </>
  )
}

function ShareModal({ loading, shareUrl, copied, error, mode, setMode, onGenerate, onCopy, onOpen, onClose }) {
  return (
    <>
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50"
        onClick={onClose}
      />
      {/* Modal */}
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        transition={{ duration: 0.2 }}
        className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-md mx-4 bg-surface rounded-2xl border border-border shadow-2xl z-50 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <Share2 className="w-4 h-4 text-primary" />
            <h3 className="text-sm font-semibold text-content">分享项目</h3>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-content-muted hover:bg-surface-hover hover:text-content transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-4">
          {/* Mode selector */}
          <div className="flex gap-2">
            <button
              onClick={() => { setMode('link'); onGenerate() }}
              className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                mode === 'link' ? 'bg-primary/10 text-primary border border-primary/30' : 'bg-surface-hover text-content-muted border border-border hover:border-border-hover'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              永久链接
            </button>
            <button
              onClick={() => { setMode('blob'); onGenerate() }}
              className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                mode === 'blob' ? 'bg-primary/10 text-primary border border-primary/30' : 'bg-surface-hover text-content-muted border border-border hover:border-border-hover'
              }`}
            >
              <ExternalLink className="w-3.5 h-3.5" />
              临时预览
            </button>
          </div>

          {/* URL display */}
          <div className="relative">
            {loading ? (
              <div className="flex items-center justify-center py-4 bg-surface-hover rounded-lg border border-border">
                <Loader2 className="w-4 h-4 animate-spin text-primary mr-2" />
                <span className="text-sm text-content-muted">生成分享链接中...</span>
              </div>
            ) : error ? (
              <div className="p-3 bg-red-500/10 rounded-lg border border-red-500/20">
                <p className="text-sm text-red-500">{error}</p>
              </div>
            ) : shareUrl ? (
              <div className="flex items-stretch gap-2">
                <input
                  readOnly
                  value={shareUrl}
                  className="flex-1 px-3 py-2.5 bg-surface-hover border border-border rounded-lg text-xs text-content font-mono truncate focus:outline-none"
                  onClick={(e) => e.target.select()}
                />
                <button
                  onClick={onCopy}
                  className={`px-3 rounded-lg transition-all flex items-center gap-1.5 text-xs font-medium ${
                    copied ? 'bg-green-500/10 text-green-500' : 'bg-primary text-white hover:opacity-90'
                  }`}
                >
                  {copied ? <><Check className="w-3.5 h-3.5" /> 已复制</> : <><Copy className="w-3.5 h-3.5" /> 复制</>}
                </button>
              </div>
            ) : (
              <div className="p-3 bg-surface-hover rounded-lg border border-border text-center">
                <p className="text-sm text-content-muted">点击下方按钮生成分享链接</p>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex gap-2">
            <button
              onClick={onGenerate}
              disabled={loading}
              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-surface-hover text-content hover:bg-surface-active text-sm font-medium transition-all disabled:opacity-50"
            >
              <Share2 className="w-4 h-4" />
              重新生成
            </button>
            {shareUrl && !loading && (
              <button
                onClick={onOpen}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-gradient-to-r from-primary to-accent text-white text-sm font-medium hover:opacity-90 transition-opacity"
              >
                <ExternalLink className="w-4 h-4" />
                打开链接
              </button>
            )}
          </div>

          {/* Info */}
          <div className="text-xs text-content-subtle space-y-1">
            <p>• <strong>永久链接</strong>：通过 API 直接访问，链接长期有效</p>
            <p>• <strong>临时预览</strong>：生成 Blob URL，仅当前会话有效</p>
          </div>
        </div>
      </motion.div>
    </>
  )
}
