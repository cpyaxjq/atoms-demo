import React, { useState, useRef, useEffect, useCallback } from 'react'
import { RefreshCw, Monitor, Tablet, Smartphone, ExternalLink, Eye } from 'lucide-react'
import { useEditorStore } from '../store/editorStore'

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
    if (!htmlFile) return '<html><body><div style="display:flex;align-items:center;justify-content:center;height:100vh;color:#999;font-family:sans-serif">暂无内容</div></body></html>'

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

  const handleRefresh = () => setRefreshKey((k) => k + 1)

  const handleOpenInNewTab = () => {
    const blob = new Blob([previewContent], { type: 'text/html' })
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank')
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  // Auto-refresh when files change
  useEffect(() => {
    setRefreshKey((k) => k + 1)
  }, [files])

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
          <button onClick={handleRefresh} className="p-2 rounded-lg text-content-muted hover:bg-surface-hover hover:text-content transition-colors" title="刷新预览">
            <RefreshCw className="w-4 h-4" />
          </button>
          <button onClick={handleOpenInNewTab} className="p-2 rounded-lg text-content-muted hover:bg-surface-hover hover:text-content transition-colors" title="新窗口打开">
            <ExternalLink className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Preview iframe */}
      <div className="flex-1 overflow-auto bg-surface-hover flex items-center justify-center p-4">
        {previewContent && previewContent.trim() ? (
          <div style={{ width: currentDevice.width, height: currentDevice.height, maxWidth: '100%', maxHeight: '100%' }}
            className="bg-white rounded-lg overflow-hidden shadow-lg transition-all duration-300">
            <iframe ref={iframeRef} key={refreshKey}
              srcDoc={previewContent}
              title="Preview"
              className="w-full h-full border-0"
              sandbox="allow-scripts allow-forms allow-modals allow-popups allow-same-origin"
              style={{ pointerEvents: 'auto' }} />
          </div>
        ) : (
          <div className="text-center text-content-muted">
            <Eye className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p className="text-sm">在对话区发送消息以生成代码</p>
            <p className="text-xs text-content-subtle mt-1">生成的应用将在此处实时预览</p>
          </div>
        )}
      </div>
    </div>
  )
}
