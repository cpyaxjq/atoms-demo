import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { RefreshCw, Monitor, Tablet, Smartphone, ExternalLink, Eye, AlertCircle, FileX, RotateCcw, Lightbulb, AlertTriangle, Sparkles, CheckCircle2, XCircle, FlaskConical, ChevronDown } from 'lucide-react'
import { useEditorStore } from '../store/editorStore'
import { useGenerationStore } from '../store/generationStore'
import { isValidHtml } from '../api/client'
import { isRealContent, isDefaultSkeleton, isDegradedPage } from '../utils/generation'
import { EXAMPLE_PROMPTS } from '../constants/templates'

const DEVICES = [
  { id: 'desktop', label: '桌面', icon: Monitor, width: '100%', height: '100%' },
  { id: 'tablet', label: '平板', icon: Tablet, width: '768px', height: '1024px' },
  { id: 'mobile', label: '手机', icon: Smartphone, width: '375px', height: '667px' },
]

// 增量 HTML 是否已具备可渲染结构（用于生成中的流式实时预览）
function looksLikeHtml(s) {
  if (!s || typeof s !== 'string') return false
  const l = s.toLowerCase()
  return l.includes('<!doctype') || l.includes('<html') || l.includes('<body') || (l.includes('<div') && s.length > 80)
}

// 加载进度卡片：生成过程中给明确阶段反馈 + 骨架，避免长时间空白
function ProgressCard({ stage }) {
  return (
    <div className="w-full max-w-md">
      <div className="flex items-center gap-2 justify-center mb-4 text-content-muted">
        <span className="relative flex h-2.5 w-2.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-60" />
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-primary" />
        </span>
        <p className="text-sm font-medium">{stage || '正在生成页面…'}</p>
      </div>
      <div className="space-y-2.5">
        <div className="h-7 w-2/3 rounded-lg shimmer-bg mx-auto" />
        <div className="h-3.5 w-full rounded-md shimmer-bg" />
        <div className="h-3.5 w-5/6 rounded-md shimmer-bg" />
        <div className="h-28 w-full rounded-xl shimmer-bg" />
        <div className="h-3.5 w-1/2 rounded-md shimmer-bg" />
      </div>
      <p className="text-xs text-content-subtle text-center mt-5">正在实时生成，请稍候…</p>
    </div>
  )
}

// 示例提示词按钮组
function ExampleChips({ onUseExample }) {
  return (
    <div className="flex flex-wrap justify-center gap-2 mt-3 max-w-md">
      {EXAMPLE_PROMPTS.slice(0, 4).map((e) => (
        <button
          key={e.label}
          onClick={() => onUseExample(e.prompt)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-surface-hover hover:bg-surface-active text-content-muted hover:text-content transition-all border border-border hover:border-border-hover focus-ring"
        >
          <span>{e.icon}</span><span>{e.label}</span>
        </button>
      ))}
    </div>
  )
}

export default function PreviewArea({ onRequestGenerate }) {
  const [device, setDevice] = useState('desktop')
  const [refreshKey, setRefreshKey] = useState(0)
  const [showSandboxDetail, setShowSandboxDetail] = useState(false)
  const iframeRef = useRef(null)
  const { files, getAllFiles } = useEditorStore()
  const genStatus = useGenerationStore((s) => s.status)
  const genMessage = useGenerationStore((s) => s.message)
  const genPrompt = useGenerationStore((s) => s.prompt)
  const genSource = useGenerationStore((s) => s.source)
  const genPartial = useGenerationStore((s) => s.partial)
  const verificationStatus = useGenerationStore((s) => s.verificationStatus)
  const verificationResult = useGenerationStore((s) => s.verificationResult)

  // 流式预览节流:LLM 每 chunk 触发一次 setStatus,srcDoc 全量重载 iframe
  // 会造成数千次 document 重载 -> 渲染进程内存暴涨,生成后期白屏/黑屏。
  // 500ms 节流 + 60KB 截断,保证生成全程预览流畅。
  const [throttledPartial, setThrottledPartial] = useState('')
  const lastUpdateRef = useRef(0)
  const timerRef = useRef(null)
  useEffect(() => {
    if (genStatus !== 'streaming') {
      if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null }
      lastUpdateRef.current = 0
      return
    }
    const now = Date.now()
    if (now - lastUpdateRef.current >= 500) {
      lastUpdateRef.current = now
      setThrottledPartial(genPartial)
    } else if (!timerRef.current) {
      timerRef.current = setTimeout(() => {
        timerRef.current = null
        lastUpdateRef.current = Date.now()
        setThrottledPartial(useGenerationStore.getState().partial)
      }, 500 - (now - lastUpdateRef.current))
    }
  }, [genPartial, genStatus])
  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current) }, [])

  // Auto-start harness injected into both streaming and final preview
  const autoStartScript = `<script>
(function(){
  function tryStart(){
    try {
      if (typeof start === 'function') start();
      else if (typeof startGame === 'function') startGame();
      else if (typeof init === 'function') init();
      else if (typeof newGame === 'function') newGame();
    } catch(e){}
  }
  function pressInitialKey(){
    try {
      document.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowUp', keyCode:38, bubbles:true}));
    } catch(e){}
  }
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(function(){ tryStart(); setTimeout(pressInitialKey, 100); }, 100);
  } else {
    window.addEventListener('load', function(){ tryStart(); setTimeout(pressInitialKey, 100); });
  }
})();
</script>`;

  // 流式预览 HTML:使用节流后的 partial;超 60KB 截断并补全结尾标签,
  // 避免大文档反复全量重建 iframe document 导致渲染进程内存暴涨。
  const partialHtml = useMemo(() => {
    let html = throttledPartial || ''
    if (!html) return ''
    if (html.length > 60000) {
      const head = html.slice(0, 60000)
      const closeIdx = head.lastIndexOf('</body>')
      html = closeIdx > 0 ? head.slice(0, closeIdx) + '</body></html>' : head + '…</body></html>'
    }
    // inject auto-start for streaming preview too
    if (html.includes('</body>')) {
      html = html.replace('</body>', `${autoStartScript}\n</body>`);
    }
    return html
  }, [throttledPartial])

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

    // Inject auto-start harness so games draw immediately on preview
    if (content.includes('</body>')) {
      content = content.replace('</body>', `${autoStartScript}\n</body>`);
    } else {
      content += autoStartScript;
    }

    return content
  }, [getAllFiles])

  const previewContent = buildPreviewHTML()

  // 是否真实可预览内容（正常生成页一律 true，绝不误隐藏）
  const hasReal = useMemo(() => isRealContent(previewContent), [previewContent])
  // 后端降级兜底页 / 编辑区初始骨架
  const degradedDetected = useMemo(() => isDegradedPage(previewContent), [previewContent])
  const isSkeleton = useMemo(() => isDefaultSkeleton(previewContent), [previewContent])

  // 展示「保留的旧代码」时，若最近一次生成失败/降级，给一条轻提示
  const showPreservedBanner = hasReal && (genStatus === 'error' || genStatus === 'degraded' || degradedDetected)

  const handleRefresh = () => setRefreshKey((k) => k + 1)

  const handleOpenInNewTab = () => {
    if (!previewContent) return
    const blob = new Blob([previewContent], { type: 'text/html' })
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank', 'noopener,noreferrer')
    // 延长 revoke 时间到 10s，避免新窗口尚未加载完就被回收
    setTimeout(() => URL.revokeObjectURL(url), 10000)
  }

  const handleRetry = () => { onRequestGenerate?.(genPrompt || '') }
  const handleUseExample = (prompt) => { onRequestGenerate?.(prompt) }

  // Determine iframe content
  const iframeContent = useMemo(() => {
    if (hasReal) return previewContent
    // 非 HTML 但非骨架/降级：原样包裹展示（尽量不丢内容）
    if (previewContent && previewContent.trim() && !isSkeleton && !degradedDetected && !isValidHtml(previewContent)) {
      return `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>body{font-family:system-ui,sans-serif;padding:20px;color:#333;background:#f9f9f9}</style></head><body><pre style="white-space:pre-wrap;word-break:break-all;font-size:14px">${previewContent.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</pre></body></html>`
    }
    return ''
  }, [hasReal, previewContent, isSkeleton, degradedDetected])

  // Auto-refresh when the *content* changes (debounced 500ms).
  // Previously this depended on the `files` array reference, which is recreated
  // on every keystroke in the editor -> the iframe rebuilt on EVERY keystroke,
  // losing scroll position and JS state. Now we watch the actual HTML string
  // and only refresh after the user pauses typing.
  useEffect(() => {
    if (!iframeContent) return
    const t = setTimeout(() => setRefreshKey((k) => k + 1), 500)
    return () => clearTimeout(t)
  }, [iframeContent])

  // ===== 渲染分支 =====
  let body
  if (hasReal) {
    body = (
      <div className="flex flex-col items-center justify-center w-full h-full">
        {showPreservedBanner && (
          <div className="mb-2 flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400 bg-amber-500/10 rounded-lg px-3 py-1.5">
            <AlertCircle className="w-3.5 h-3.5" />
            上次生成未成功，当前显示已为你保留的代码
          </div>
        )}
        {genStatus === 'success' && genSource === 'builtin' && (
          <div className="mb-2 flex items-center gap-1.5 text-xs text-sky-600 dark:text-sky-400 bg-sky-500/10 rounded-lg px-3 py-1.5">
            <AlertCircle className="w-3.5 h-3.5" />
            LLM 暂时不可用，本次展示离线内置应用
          </div>
        )}
        <div style={{ width: currentDevice.width, height: currentDevice.height, maxWidth: '100%', maxHeight: '100%' }}
          className="bg-white rounded-lg overflow-hidden shadow-lg transition-all duration-300">
          <iframe ref={iframeRef} key={refreshKey}
            srcDoc={iframeContent}
            title="页面预览"
            className="w-full h-full border-0"
            // allow-same-origin: needed so canvas games can read/write their own
            // canvas pixels (getImageData/toDataURL) and keyboard events fire
            // reliably. srcDoc content is same-origin-local, no security risk.
            sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups"
            style={{ pointerEvents: 'auto' }}
            onLoad={() => {
              // Critical: sandbox iframes do NOT receive keyboard focus by default.
              // Without this, arrow keys do nothing even though the game listener exists.
              try { iframeRef.current?.contentWindow?.focus() } catch(e) {}
            }} />
        </div>

        {/* 沙箱验证详情面板：展开后展示后端 headless chromium 实际运行的每一步证据 */}
        {showSandboxDetail && verificationResult && (
          <div className="mt-2 w-full max-w-md bg-surface-hover rounded-lg p-3 text-xs">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5 font-medium text-content">
                <FlaskConical className="w-3.5 h-3.5 text-primary" />
                后端沙箱验证详情
              </div>
              <span className="text-content-muted">
                {verificationResult.duration_ms ? `${verificationResult.duration_ms}ms` : ''}
              </span>
            </div>
            <div className="text-content-muted mb-2 leading-relaxed">
              后端在独立临时目录用 headless Chromium 渲染此应用，自动模拟按键/点击/输入，
              对比交互前后的 DOM/canvas 状态，验证完成后回收沙箱。
            </div>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {(verificationResult.scenarios || []).map((sc, i) => (
                <div key={i} className="border-l-2 pl-2"
                  style={{ borderColor: sc.passed ? '#22c55e' : '#f59e0b' }}>
                  <div className="flex items-center gap-1.5 font-medium">
                    {sc.passed
                      ? <CheckCircle2 className="w-3 h-3 text-green-500" />
                      : <XCircle className="w-3 h-3 text-amber-500" />}
                    {sc.name}
                    {sc.duration_ms ? <span className="text-content-muted">{sc.duration_ms}ms</span> : null}
                  </div>
                  {(sc.steps || []).map((step, j) => (
                    <div key={j} className="text-content-muted mt-0.5 flex items-start gap-1">
                      <span className={step.success ? 'text-green-500' : 'text-amber-500'}>
                        {step.success ? '✓' : '✗'}
                      </span>
                      <span>
                        {step.action}{step.detail ? `: ${step.detail}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    )
  } else if (genStatus === 'connecting') {
    body = <ProgressCard stage="已连接，正在理解你的需求…" />
  } else if (genStatus === 'streaming') {
    // 流式实时预览：增量 HTML 具备结构后即时渲染；否则展示骨架进度
    if (partialHtml && looksLikeHtml(partialHtml)) {
      body = (
        <div className="flex flex-col items-center justify-center w-full h-full">
          <div className="mb-2 flex items-center gap-1.5 text-xs text-primary bg-primary/10 rounded-lg px-3 py-1.5">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-60" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-primary" />
            </span>
            正在实时生成预览…
          </div>
          <div style={{ width: currentDevice.width, height: currentDevice.height, maxWidth: '100%', maxHeight: '100%' }}
            className="bg-white rounded-lg overflow-hidden shadow-lg transition-all duration-300">
            <iframe key={refreshKey} srcDoc={partialHtml} title="Live Preview"
              className="w-full h-full border-0"
              sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups" />
          </div>
        </div>
      )
    } else {
      body = <ProgressCard stage="正在生成页面，即将呈现…" />
    }
  } else if (genStatus === 'error') {
    body = (
      <div className="text-center max-w-md">
        <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-red-500/10 flex items-center justify-center">
          <AlertTriangle className="w-7 h-7 text-red-500" />
        </div>
        <p className="text-sm font-semibold text-red-500 mb-1">生成失败</p>
        <p className="text-xs text-content-muted mb-4 whitespace-pre-wrap break-words">{genMessage || '生成服务暂时不可用，请稍后重试。'}</p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button onClick={handleRetry} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-medium hover:opacity-90 transition focus-ring">
            <RotateCcw className="w-3.5 h-3.5" />重新生成
          </button>
        </div>
        <p className="text-xs text-content-subtle mt-4 flex items-center justify-center gap-1"><Lightbulb className="w-3.5 h-3.5" />也可以试试这些示例</p>
        <ExampleChips onUseExample={handleUseExample} />
      </div>
    )
  } else if (genStatus === 'degraded' || degradedDetected) {
    body = (
      <div className="text-center max-w-md">
        <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-amber-500/10 flex items-center justify-center">
          <AlertTriangle className="w-7 h-7 text-amber-500" />
        </div>
        <p className="text-sm font-semibold text-amber-500 mb-1">这次没能生成真实页面</p>
        <p className="text-xs text-content-muted mb-4 whitespace-pre-wrap break-words">
          {genMessage || '服务端返回的是通用兜底页（可能模型暂时不可用）。你可以重试，或换个更具体的描述。'}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button onClick={handleRetry} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-medium hover:opacity-90 transition focus-ring">
            <RotateCcw className="w-3.5 h-3.5" />重新生成
          </button>
        </div>
        <p className="text-xs text-content-subtle mt-4 flex items-center justify-center gap-1"><Lightbulb className="w-3.5 h-3.5" />换个更具体的描述试试</p>
        <ExampleChips onUseExample={handleUseExample} />
      </div>
    )
  } else if (iframeContent) {
    // 非 HTML 纯文本等边缘内容，原样展示（不空白）
    body = (
      <div style={{ width: currentDevice.width, height: currentDevice.height, maxWidth: '100%', maxHeight: '100%' }}
        className="bg-white rounded-lg overflow-hidden shadow-lg transition-all duration-300">
        <iframe ref={iframeRef} key={refreshKey} srcDoc={iframeContent} title="Preview"
          className="w-full h-full border-0"
          sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups"
          onLoad={() => { try { iframeRef.current?.contentWindow?.focus() } catch(e) {} }} />
      </div>
    )
  } else {
    // 空态：首次进入，给明确的引导 + 一键示例，绝不空白
    body = (
      <div className="text-center max-w-md">
        <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-primary to-accent flex items-center justify-center shadow-glow float-animation">
          <Sparkles className="w-8 h-8 text-white" />
        </div>
        <p className="text-sm font-semibold text-content mb-1.5">还没有可预览的页面</p>
        <p className="text-xs text-content-muted mb-4 leading-relaxed">在左侧描述你想要的应用，或点一个示例直接开始</p>
        <ExampleChips onUseExample={handleUseExample} />
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full bg-surface">
      {/* Toolbar */}
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5 shrink-0 bg-surface">
        <div className="flex items-center gap-1">
          {DEVICES.map((d) => {
            const Icon = d.icon
            return (
              <button key={d.id} onClick={() => setDevice(d.id)}
                aria-label={`切换到${d.label}视图`}
                aria-pressed={device === d.id}
                className={`p-2 rounded-lg transition-all focus-ring ${
                  device === d.id ? 'bg-surface-active text-primary' : 'text-content-muted hover:bg-surface-hover hover:text-content'}`}
                title={d.label}>
                <Icon className="w-4 h-4" aria-hidden="true" />
              </button>
            )
          })}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-content-subtle">{currentDevice.label}</span>
          {hasReal && (
            <span className="text-xs text-green-500 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500" />有效
            </span>
          )}
          {/* 后端沙箱验证状态徽章（可点击展开详情，证明后端真的在沙箱里跑过代码） */}
          {verificationStatus === 'verifying' && (
            <span className="text-xs text-blue-600 bg-blue-50 dark:bg-blue-500/10 rounded-full px-2 py-0.5 flex items-center gap-1 animate-pulse font-medium">
              <FlaskConical className="w-3 h-3" />后端沙箱验证中…
            </span>
          )}
          {(verificationStatus === 'passed' || verificationStatus === 'failed') && verificationResult && (
            <button
              onClick={() => setShowSandboxDetail((v) => !v)}
              className={`text-xs rounded-full px-2 py-0.5 flex items-center gap-1 font-medium transition-colors ${
                verificationStatus === 'passed'
                  ? 'text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-500/10 hover:bg-green-100 dark:hover:bg-green-500/20'
                  : 'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/20'
              }`}
              title="点击查看沙箱验证详情"
            >
              {verificationStatus === 'passed'
                ? <CheckCircle2 className="w-3 h-3" />
                : <XCircle className="w-3 h-3" />}
              沙箱验证 {verificationResult.passed}/{verificationResult.total_scenarios}
              <ChevronDown className={`w-3 h-3 transition-transform ${showSandboxDetail ? 'rotate-180' : ''}`} />
            </button>
          )}
          {(genStatus === 'error' || degradedDetected) && !hasReal && (
            <span className="text-xs text-red-500 flex items-center gap-1">
              <AlertCircle className="w-3 h-3" />未完成
            </span>
          )}
          <button onClick={handleRefresh} className="p-2 rounded-lg text-content-muted hover:bg-surface-hover hover:text-content transition-colors" title="刷新预览" aria-label="刷新预览">
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
          </button>
          {hasReal && (
            <button onClick={handleOpenInNewTab} className="p-2 rounded-lg text-content-muted hover:bg-surface-hover hover:text-content transition-colors" title="新窗口打开" aria-label="在新窗口打开预览">
              <ExternalLink className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Preview area */}
      <div className="flex-1 overflow-auto bg-surface-hover flex items-center justify-center p-4">
        {body}
      </div>
    </div>
  )
}
