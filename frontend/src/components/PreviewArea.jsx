import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { RefreshCw, Monitor, Tablet, Smartphone, ExternalLink, Eye, AlertCircle, FileX } from 'lucide-react'
import { useEditorStore } from '../store/editorStore'
import { isValidHtml } from '../api/client'

const DEVICES = [
  { id: 'desktop', label: '桌面', icon: Monitor, width: '100%', height: '100%' },
  { id: 'tablet', label: '平板', icon: Tablet, width: '768px', height: '1024px' },
  { id: 'mobile', label: '手机', icon: Smartphone, width: '375px', height: '667px' },
]

export default function PreviewArea() {
  const [device, setDevice] = useState('desktop')
  const [refreshKey, setRefreshKey] = useState(0)
  const iframeRef = useRef(null)
  const { files, getAllFiles } = useEditorStore()

  const currentDevice = DEVICES.find((d) => d.id === device) || DEVICES[0]

  // Build the HTML content for the iframe
  const buildPreviewHTML = useCallback(() => {
    const allFiles = getAllFiles()
    // Find the main HTML file
    const htmlFile = allFiles.find((f) => f.name.endsWith('.html')) || allFiles[0]
    if (!htmlFile) return ''

    let content = htmlFile.content || ''

    // If we have CSS files, inject them
    const cssFiles = allFiles.filter((f) => f.name.endsWith('.css') && f.name !== htmlFile.name)
    if (cssFiles.length > 0 && content.includes('</head>')) {
      const cssTags = cssFiles.map((f) => `<style>\n${f.content}\n</style>`).join('\n')
      content = content.replace('</head>', `${cssTags}\n</head>`)
    }

    // If we have JS files, inject them
    const jsFiles = allFiles.filter((f) => (f.name.endsWith('.js') || f.name.endsWith('.jsx')) && f.name !== htmlFile.name)
    if (jsFiles.length > 0 && content.includes('</body>')) {
      const jsTags = jsFiles.map((f) => `<script>\n${f.content}\n</script>`).join('\n')
      content = content.replace('</body>', `${jsTags}\n</body>`)
    }

    return content
  }, [getAllFiles])

  const previewContent = buildPreviewHTML()

  // Validate the preview content
  const previewState = useMemo(() => {
    if (!previewContent || !previewContent.trim()) {
      return { status: 'empty' }
    }
    if (!isValidHtml(previewContent)) {
      // Content exists but is not valid HTML
      // Check for common error patterns from backend
      const lower = previewContent.toLowerCase()
      if (lower.includes('未匹配') || lower.includes('not found') || lower.includes('error')) {
        return { status: 'error', message: '生成的内容不是有效的HTML', detail: previewContent.slice(0, 200) }
      }
      // It might be plain text or partial HTML — wrap it
      return { status: 'invalid', content: previewContent }
    }
    return { status: 'valid', content: previewContent }
  }, [previewContent])

  const handleRefresh = () => setRefreshKey((k) => k + 1)

  const handleOpenInNewTab = () => {
    const content = previewState.content || previewContent
    if (!content) return
    const blob = new Blob([content], { type: 'text/html' })
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank')
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  // Auto-refresh when files change
  useEffect(() => {
    setRefreshKey((k) => k + 1)
  }, [files])

  // Determine what to render in the iframe
  const iframeContent = useMemo(() => {
    if (previewState.status === 'valid') return previewState.content
    if (previewState.status === 'invalid') {
      // Wrap non-HTML content in a basic HTML structure for display
      return `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>body{font-family:system-ui,sans-serif;padding:20px;color:#333;background:#f9f9f9}</style></head><body><pre style="white-space:pre-wrap;word-break:break-all;font-size:14px">${previewState.content.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</pre></body></html>`
    }
    return ''
  }, [previewState])

  return (
    <div className="flex flex-col h-full bg-surface">
      {/* Toolbar */}
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5 shrink-0">
        <div className="flex items-center gap-1">
          {DEVICES.map((d) => {
            const Icon = d.icon
            return (
              <button key={d.id} onClick={() => setDevice(d.id)}
                className={`p-2 rounded-lg transition-colors ${
                  device === d.id ? 'bg-surface-active text-primary' : 'text-content-muted hover:bg-surface-hover hover:text-content'}`}>
                <Icon className="w-4 h-4" />
              </button>
            )
          })}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-content-subtle">{currentDevice.label}</span>
          {previewState.status === 'valid' && (
            <span className="text-xs text-green-500 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500" />有效
            </span>
          )}
          {previewState.status === 'error' && (
            <span className="text-xs text-red-500 flex items-center gap-1">
              <AlertCircle className="w-3 h-3" />错误
            </span>
          )}
          <button onClick={handleRefresh} className="p-2 rounded-lg text-content-muted hover:bg-surface-hover hover:text-content transition-colors" title="刷新预览">
            <RefreshCw className="w-4 h-4" />
          </button>
          {previewState.status === 'valid' && (
            <button onClick={handleOpenInNewTab} className="p-2 rounded-lg text-content-muted hover:bg-surface-hover hover:text-content transition-colors" title="新窗口打开">
              <ExternalLink className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Preview iframe */}
      <div className="flex-1 overflow-auto bg-surface-hover flex items-center justify-center p-4">
        {previewState.status === 'empty' ? (
          <div className="text-center text-content-muted">
            <Eye className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p className="text-sm">在对话区发送消息以生成代码</p>
            <p className="text-xs text-content-subtle mt-1">生成的应用将在此处实时预览</p>
          </div>
        ) : previewState.status === 'error' ? (
          <div className="text-center max-w-md">
            <AlertCircle className="w-12 h-12 mx-auto mb-3 text-red-500 opacity-60" />
            <p className="text-sm font-medium text-red-500 mb-2">{previewState.message}</p>
            <p className="text-xs text-content-muted mb-4">后端返回的内容不包含有效的HTML代码</p>
            {previewState.detail && (
              <div className="bg-surface-active rounded-lg p-3 text-left">
                <p className="text-xs text-content-subtle font-mono break-all">{previewState.detail}</p>
              </div>
            )}
            <p className="text-xs text-content-subtle mt-4">请尝试重新生成或修改描述后重试</p>
          </div>
        ) : iframeContent ? (
          <div style={{ width: currentDevice.width, height: currentDevice.height, maxWidth: '100%', maxHeight: '100%' }}
            className="bg-white rounded-lg overflow-hidden shadow-lg transition-all duration-300">
            <iframe ref={iframeRef} key={refreshKey}
              srcDoc={iframeContent}
              title="Preview"
              className="w-full h-full border-0"
              sandbox="allow-scripts allow-forms allow-modals allow-popups allow-same-origin"
              style={{ pointerEvents: 'auto' }} />
          </div>
        ) : (
          <div className="text-center text-content-muted">
            <FileX className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p className="text-sm">暂无可预览的内容</p>
          </div>
        )}
      </div>
    </div>
  )
}
