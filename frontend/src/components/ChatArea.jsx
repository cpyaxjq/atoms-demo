import React, { useState, useRef, useEffect, useCallback, forwardRef, useImperativeHandle } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Send, Square, Sparkles, Code2, Eye, History, Share2, PanelLeftClose, PanelLeftOpen, AlertTriangle, RotateCcw, Lightbulb } from 'lucide-react'
import { useChatStore } from '../store/chatStore'
import { useEditorStore } from '../store/editorStore'
import { useProjectStore } from '../store/projectStore'
import { useModelStore } from '../store/modelStore'
import { useGenerationStore } from '../store/generationStore'
import { chatApi, isValidHtml } from '../api/client'
import { QUICK_COMMANDS, EXAMPLE_PROMPTS } from '../constants/templates'
import { isDegradedPage } from '../utils/generation'
import { buildErrorMessage, buildSuccessSummary } from '../utils/chatHelpers'
import ModelSelector from './ModelSelector'
import ShareButton from './ShareButton'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

// 生成失败 / 降级时的友好提示卡片：说明原因 + 重试 + 示例提示词引导
function ErrorCard({ message, onRetry, onUseExample }) {
  const prompt = message.retryPrompt || ''
  const isDegraded = !!message.degraded
  return (
    <div className={`mt-1 rounded-xl border p-3 ${isDegraded ? 'border-amber-500/40 bg-amber-500/5' : 'border-red-500/30 bg-red-500/5'}`}>
      <div className="flex items-start gap-2">
        <AlertTriangle className={`w-4 h-4 mt-0.5 shrink-0 ${isDegraded ? 'text-amber-500' : 'text-red-500'}`} />
        <div className="flex-1 min-w-0">
          <p className={`text-xs font-semibold mb-1 ${isDegraded ? 'text-amber-500' : 'text-red-500'}`}>
            {isDegraded ? '这次没能生成真实页面' : '生成失败'}
          </p>
          <p className="text-xs text-content-muted whitespace-pre-wrap break-words leading-relaxed">
            {message.errorMessage || message.content}
          </p>
          <div className="flex flex-wrap items-center gap-2 mt-2.5">
            <button
              onClick={() => onRetry(prompt)}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary text-white text-xs font-medium hover:opacity-90 transition focus-ring"
            >
              <RotateCcw className="w-3 h-3" />重新生成
            </button>
            {EXAMPLE_PROMPTS.slice(0, 2).map((e) => (
              <button
                key={e.label}
                onClick={() => onUseExample(e.prompt)}
                className="px-2.5 py-1 rounded-lg bg-surface-active text-content-muted text-xs hover:text-content transition focus-ring"
              >
                试试：{e.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function MessageBubble({ message, onRetry, onUseExample }) {
  const isUser = message.role === 'user'
  const isErrorLike = !!message.error || !!message.degraded
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
      className={`flex gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
      <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
        isUser ? 'bg-surface-active' : 'bg-gradient-to-br from-primary to-accent'}`}>
        {isUser ? <span className="text-sm">🧑</span> : <Sparkles className="w-4 h-4 text-white" />}
      </div>
      <div className={`flex-1 min-w-0 ${isUser ? 'max-w-[70%]' : 'max-w-[85%]'}`}>
        <div className={`rounded-xl px-4 py-3 ${isUser ? 'bg-primary text-white' : 'bg-surface-hover text-content'}`}>
          {isUser ? (
            <p className="text-sm whitespace-pre-wrap break-words">{message.content}</p>
          ) : isErrorLike ? (
            <ErrorCard message={message} onRetry={onRetry} onUseExample={onUseExample} />
          ) : (
            <div className="markdown-body text-sm">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content || ''}</ReactMarkdown>
            </div>
          )}
        </div>
        {message.generatedCode && (
          <div className="mt-2 flex items-center gap-2 text-xs text-content-muted">
            <Code2 className="w-3.5 h-3.5" />
            <span>已生成 {message.generatedFiles?.length || 1} 个文件</span>
          </div>
        )}
      </div>
    </motion.div>
  )
}

function StreamingMessage({ content, thinkContent, genStatus, verificationStatus }) {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setElapsed((e) => e + 1), 1000)
    return () => clearInterval(t)
  }, [])

  const codeLen = (content || '').length
  const thinkLen = (thinkContent || '').length

  // 阶段：0 准备 / 1 思考 / 2 编写 / 3 验证
  let phase = 0
  if (verificationStatus === 'verifying' || verificationStatus === 'passed' || verificationStatus === 'failed') phase = 3
  else if (genStatus === 'streaming' && codeLen > 0) phase = 2
  else if (genStatus === 'streaming' || thinkLen > 0) phase = 1

  // 进度估算：准备 6% → 思考上限 34% → 编写上限 88% → 验证 100%
  let progress = 6
  if (phase === 1) progress = Math.min(34, 12 + thinkLen / 60)
  if (phase === 2) progress = Math.min(88, 36 + codeLen / 260)
  if (phase === 3) progress = verificationStatus === 'passed' ? 100 : 94

  const steps = ['准备', '思考', '编写', '验证']
  const stageLabel = phase === 0 ? '正在连接模型…' : phase === 1 ? '模型思考中…' : phase === 2 ? '正在编写页面代码…' : '正在沙箱验证交互…'
  const mm = String(Math.floor(elapsed / 60)).padStart(2, '0')
  const ss = String(elapsed % 60).padStart(2, '0')

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="flex gap-3 flex-row">
      <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-gradient-to-br from-primary to-accent">
        <Sparkles className="w-4 h-4 text-white" />
      </div>
      <div className="flex-1 min-w-0 max-w-[85%]">
        <div className="rounded-xl px-4 py-3 bg-surface-hover text-content border border-border/60">
          {/* 顶部：阶段状态 + 计时 */}
          <div className="flex items-center gap-2 mb-2.5">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-60" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-primary" />
            </span>
            <p className="text-sm text-content font-medium">{stageLabel}</p>
            <span className="ml-auto text-xs text-content-subtle tabular-nums">{mm}:{ss}</span>
          </div>

          {/* 步骤指示 */}
          <div className="flex items-center gap-2 mb-2.5">
            {steps.map((s, i) => (
              <div key={s} className="flex items-center gap-1.5">
                <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold ${
                  i <= phase ? 'bg-primary text-white' : 'bg-surface-active text-content-subtle'
                }`}>{i < phase ? '✓' : i + 1}</span>
                <span className={`text-xs ${i <= phase ? 'text-content' : 'text-content-subtle'}`}>{s}</span>
                {i < steps.length - 1 && <span className={`w-4 h-px ${i < phase ? 'bg-primary' : 'bg-border'}`} />}
              </div>
            ))}
          </div>

          {/* 进度条 */}
          <div className="h-1.5 rounded-full bg-surface-active overflow-hidden mb-2.5">
            <div
              className="h-full rounded-full bg-gradient-to-r from-primary to-accent transition-all duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>

          {/* 实时字数统计 */}
          <div className="flex items-center gap-3 text-xs text-content-subtle mb-2">
            {thinkLen > 0 && <span>思考 {thinkLen} 字符</span>}
            {codeLen > 0 && <span className="text-primary font-medium">已生成 {codeLen} 字符</span>}
            {codeLen === 0 && thinkLen === 0 && <span>等待模型响应…</span>}
          </div>

          {/* 思考片段（尚未开始输出代码时折叠展示） */}
          {thinkContent && codeLen === 0 && (
            <div className="text-xs text-content-subtle italic opacity-70 truncate mb-2">
              {thinkContent.slice(-120)}
            </div>
          )}

          {/* 代码尾部预览 */}
          {codeLen > 0 && (
            <div className="code-block text-xs text-content-subtle bg-surface-active rounded-lg p-3 max-h-32 overflow-hidden">
              <pre className="whitespace-pre-wrap break-all">{content.slice(-200)}</pre>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  )
}

function WelcomeScreen({ onQuickCommand }) {
  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}
      className="flex flex-col items-center justify-center h-full text-center py-8 aurora-bg">
      <div className="relative z-10 flex flex-col items-center">
        <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-primary to-accent flex items-center justify-center mb-6 shadow-glow float-animation">
          <Sparkles className="w-10 h-10 text-white" />
        </div>
        <h2 className="text-3xl font-bold gradient-text-premium mb-3 tracking-tight">Atoms Demo</h2>
        <p className="text-content-muted text-sm mb-2 max-w-md leading-relaxed">
          用一句话描述你想要的应用，AI 会为你生成可运行的完整页面
        </p>
        <p className="text-content-subtle text-xs mb-8 max-w-md">
          支持实时预览 · 多轮迭代 · 代码编辑 · 项目管理 · 分享链接
        </p>

        {/* 示例提示词：一键试玩，降低小白上手门槛 */}
        <div className="w-full max-w-2xl mb-6">
          <p className="text-xs text-content-subtle mb-3 flex items-center justify-center gap-1.5">
            <Lightbulb className="w-3.5 h-3.5" />不知道做什么？点一个示例试试
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {EXAMPLE_PROMPTS.map((e) => (
              <button key={e.label} onClick={() => onQuickCommand(e.prompt)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium bg-surface-hover hover:bg-surface-active text-content-muted hover:text-primary transition-all border border-border/50 hover:border-primary/40 focus-ring card-hover">
                <span className="text-base">{e.icon}</span><span>{e.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 max-w-2xl w-full">
          {QUICK_COMMANDS.map((cmd) => (
            <button key={cmd.label} onClick={() => onQuickCommand(cmd.prompt)}
              className="flex items-center gap-2.5 px-4 py-3.5 rounded-xl bg-surface-hover hover:bg-surface-active border border-border/50 hover:border-primary/40 text-left transition-all group focus-ring card-hover min-h-[72px]">
              <span className="text-xl shrink-0">{cmd.icon}</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-content group-hover:text-primary transition-colors">{cmd.label}</p>
                <p className="text-xs text-content-subtle truncate">{cmd.prompt}</p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </motion.div>
  )
}

const ChatArea = forwardRef(function ChatArea({ onCodeGenerated, onSwitchToPreview, onToggleHistory, onToggleCollapse, isCollapsed }, ref) {
  const [input, setInput] = useState('')
  const messagesEndRef = useRef(null)
  const textareaRef = useRef(null)
  const abortControllerRef = useRef(null)
  const { messages, isStreaming, streamContent, addMessage, setStreaming, setStreamContent, appendStreamContent, currentProjectId } = useChatStore()
  const { setFiles } = useEditorStore()
  const { createProject, setCurrentProject, currentProject } = useProjectStore()
  const { getSelectedModelId } = useModelStore()
  const genStatus = useGenerationStore((s) => s.status)
  // Unconditional hook — must NOT be called inside a conditional JSX
  // (that would change hook count when streaming toggles and crash React
  // with "Rendered fewer hooks than expected").
  const verificationStatus = useGenerationStore((s) => s.verificationStatus)
  const [thinkContent, setThinkContent] = useState('')

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, streamContent])
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 200) + 'px'
    }
  }, [input])

  // 「新建对话」等外部操作把生成状态重置为 idle 时,中止进行中的 SSE,
  // 避免流回调继续往已清空的会话里写状态（偶发黑屏的诱因之一）。
  const wasStreamingRef = useRef(false)
  useEffect(() => {
    if (genStatus !== 'idle' && genStatus !== '') wasStreamingRef.current = true
    else if (wasStreamingRef.current) {
      wasStreamingRef.current = false
      abortControllerRef.current?.abort()
      setStreaming(false); setStreamContent(''); setThinkContent('')
    }
  }, [genStatus, setStreaming, setStreamContent])

  const handleSend = useCallback(async (promptText) => {
    const prompt = (promptText || input.trim() || '').trim()
    if (!prompt || isStreaming) return
    setInput('')
    addMessage({ role: 'user', content: prompt })
    setStreaming(true)
    setStreamContent('')
    setThinkContent('')
    const assistantMsgId = addMessage({ role: 'assistant', content: '' })
    let codeContent = ''
    let textContent = ''
    abortControllerRef.current = new AbortController()
    // Register globally so project switching / App-level resets can abort it
    useChatStore.getState().setAbortController(abortControllerRef.current)

    // Get selected model and project context
    const model = getSelectedModelId()
    const projectId = currentProjectId || currentProject?.id
    const existingMessages = useChatStore.getState().getMessagesForApi()
    // Get current code for iterative modification
    const currentCode = useEditorStore.getState().getAllFiles().find(f => f.name.endsWith('.html'))?.content || ''

    // 进入「连接中」阶段，预览区据此展示进度
    useGenerationStore.getState().setStatus('connecting', { message: '', prompt, source: '', partial: '' })

    await chatApi.stream(prompt, {
      model,
      projectId,
      messages: existingMessages,
      currentCode: currentCode || undefined,
      onText: (chunk) => { textContent += chunk },
      onThink: (chunk) => { setThinkContent((prev) => prev + chunk) },
      onCode: (chunk) => {
        codeContent += chunk
        appendStreamContent(chunk)
        // 进入「生成中」阶段，并实时更新流式预览增量（partial）
        useGenerationStore.getState().setStatus('streaming', { prompt, partial: codeContent })
      },
      onComplete: ({ code, text, project, raw }) => {
        let finalCode = code || codeContent
        const finalText = text || textContent
        // 后端 done 事件显式来源标记：source = "llm" | "builtin"（builtin 为真实离线内置应用，degraded:true）
        const source = (raw && raw.source) || 'llm'
        const isBuiltin = source === 'builtin'

        // 若代码为空但文本里是完整 HTML，则用文本
        if (!finalCode && finalText && isValidHtml(finalText)) {
          finalCode = finalText
        }

        // 防御性兜底：仅当内容仍是「通用占位页」特征时才降级（后端承诺不再返回，此处为保险）
        const isPlaceholder = isDegradedPage(finalCode) || isDegradedPage(finalText)
        if (isPlaceholder) {
          const msg = '这次没能生成真实页面：服务端返回的是通用占位页（可能模型暂时不可用）。你可以点「重新生成」再试，或换个更具体的描述。当前代码已为你保留。'
          useChatStore.getState().updateMessage(assistantMsgId, {
            content: msg, degraded: true, errorMessage: msg, retryPrompt: prompt,
          })
          useGenerationStore.getState().setStatus('degraded', { message: msg, prompt, source, partial: '' })
          setStreaming(false); setStreamContent(''); setThinkContent('')
          return
        }

        // 无有效代码：按失败处理，不静默伪造本地兜底页
        if (!finalCode || !isValidHtml(finalCode)) {
          const msg = '这次没有拿到可运行的页面代码（模型本次返回为空或不完整）。你可以点「重新生成」再试，或换个描述。当前代码已为你保留。'
          useChatStore.getState().updateMessage(assistantMsgId, {
            content: msg, error: true, errorMessage: msg, retryPrompt: prompt,
          })
          useGenerationStore.getState().setStatus('error', { message: msg, prompt, source, partial: '' })
          setStreaming(false); setStreamContent(''); setThinkContent('')
          return
        }

        // 成功：source = llm 或 builtin 一律正常预览（builtin 仅多一条轻提示，绝不隐藏）
        const builtinNote = isBuiltin ? 'LLM 暂时不可用，已为你返回离线内置应用。' : ''
        const summaryText = buildSuccessSummary(isBuiltin, finalText, prompt, isValidHtml)
        useChatStore.getState().updateMessage(assistantMsgId, {
          content: summaryText,
          generatedCode: finalCode,
          generatedFiles: [{ name: 'index.html', language: 'html', content: finalCode }],
        })
        setFiles([{ name: 'index.html', language: 'html', content: finalCode }])
        if (project?.id) {
          setCurrentProject(project)
          useChatStore.getState().setCurrentProjectId(project.id)
        } else {
          createProject({ name: prompt.slice(0, 30) + (prompt.length > 30 ? '...' : ''), prompt, generatedCode: finalCode, files: [{ name: 'index.html', language: 'html', content: finalCode }], description: 'AI生成的应用代码' })
            .then((p) => { setCurrentProject(p); useChatStore.getState().setCurrentProjectId(p?.id) })
        }
        useGenerationStore.getState().setStatus('success', { prompt, source, message: builtinNote, partial: '' })
        setStreaming(false); setStreamContent(''); setThinkContent('')
        if (onCodeGenerated) onCodeGenerated({ code: finalCode })
      },
      onError: (errMsg, raw) => {
        // 失败：不静默本地兜底、不覆盖当前代码；给出友好可操作的错误提示
        const reason = (raw && raw.reason) || ''
        const detail = (errMsg && String(errMsg).trim()) || '生成服务暂时不可用'
        const msg = buildErrorMessage(errMsg, raw)
        useChatStore.getState().updateMessage(assistantMsgId, {
          content: msg, error: true, errorMessage: detail, retryPrompt: prompt,
        })
        useGenerationStore.getState().setStatus('error', { message: detail, prompt, reason, partial: '' })
        setStreaming(false); setStreamContent(''); setThinkContent('')
      },
      onVerifying: () => {
        useGenerationStore.getState().setVerification('verifying')
      },
      onVerifyProgress: (scenario, passed, message) => {
        useGenerationStore.getState().addVerificationProgress({ scenario, passed, message })
      },
      onVerificationResult: (result) => {
        useGenerationStore.getState().setVerification(
          result.success ? 'passed' : 'failed',
          result
        )
      },
      signal: abortControllerRef.current.signal,
    })
  }, [input, isStreaming, addMessage, setStreaming, setStreamContent, appendStreamContent, setFiles, createProject, setCurrentProject, onCodeGenerated, getSelectedModelId, currentProjectId, currentProject])

  // 暴露 send 给父组件（供预览区「重试」按钮跨栏触发）
  useImperativeHandle(ref, () => ({ send: (p) => handleSend(p) }), [handleSend])

  const handleStop = () => {
    abortControllerRef.current?.abort()
    setStreaming(false); setStreamContent(''); setThinkContent('')
    useGenerationStore.getState().setStatus('idle', { partial: '' })
  }
  const handleKeyDown = (e) => {
    // Enter 发送，Shift+Enter 换行；Cmd/Ctrl+Enter 也可发送
    if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      e.preventDefault()
      handleSend()
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault()
      handleSend()
    }
  }

  const projectId = currentProjectId || currentProject?.id

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar with model selector and action buttons */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-border shrink-0 bg-surface gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {onToggleCollapse && (
            <button
              onClick={onToggleCollapse}
              className="p-1.5 rounded-lg text-content-muted hover:bg-surface-hover hover:text-content transition-colors shrink-0"
              title="折叠对话栏"
              aria-label="折叠对话栏"
            >
              <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          <ModelSelector compact />
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {onToggleHistory && (
            <button
              onClick={onToggleHistory}
              disabled={!projectId}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-content-muted hover:text-primary hover:bg-surface-hover transition-all disabled:opacity-30 disabled:cursor-not-allowed focus-ring"
              title="版本历史"
              aria-label="查看版本历史"
              aria-disabled={!projectId}
            >
              <History className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">历史</span>
            </button>
          )}
          <ShareButton projectId={projectId} compact />
        </div>
      </div>

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-4 min-w-0" role="log" aria-label="对话消息" aria-live="polite">
        {messages.length === 0 && !isStreaming && (
          <WelcomeScreen onQuickCommand={handleSend} />
        )}
        {messages.map((msg) => (
          <MessageBubble key={msg.id} message={msg} onRetry={handleSend} onUseExample={handleSend} />
        ))}
        {isStreaming && <StreamingMessage content={streamContent} thinkContent={thinkContent} genStatus={genStatus} verificationStatus={verificationStatus} />}
        <div ref={messagesEndRef} />
      </div>

      {/* Input area */}
      <div className="border-t border-border p-3 sm:p-4 shrink-0">
        {messages.length === 0 && !isStreaming && (
          <div className="flex flex-wrap gap-2 mb-2.5">
            {QUICK_COMMANDS.map((cmd) => (
              <button key={cmd.label} onClick={() => handleSend(cmd.prompt)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-surface-hover hover:bg-surface-active text-content-muted hover:text-content transition-all border border-border/50 hover:border-border-hover focus-ring">
                <span>{cmd.icon}</span><span>{cmd.label}</span>
              </button>
            ))}
          </div>
        )}
        <div className="relative flex items-end gap-2 bg-surface-hover rounded-xl border border-border focus-within:border-primary transition-colors">
          <textarea ref={textareaRef} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={handleKeyDown}
            placeholder="描述你想要构建的应用... (Enter发送, Shift+Enter换行)" rows={1}
            aria-label="输入你想构建的应用描述"
            className="flex-1 min-w-0 bg-transparent px-4 py-3 text-sm text-content placeholder:text-content-subtle resize-none focus:outline-none max-h-[200px]" disabled={isStreaming} />
          <div className="p-2 shrink-0">
            {isStreaming ? (
              <button onClick={handleStop} className="w-9 h-9 rounded-lg bg-red-500/10 text-red-500 hover:bg-red-500/20 flex items-center justify-center transition-colors focus-ring" aria-label="停止生成">
                <Square className="w-4 h-4" aria-hidden="true" fill="currentColor" />
              </button>
            ) : (
              <button onClick={() => handleSend()} disabled={!input.trim()}
                className="w-9 h-9 rounded-lg bg-gradient-to-r from-primary to-accent text-white flex items-center justify-center transition-all hover:opacity-90 disabled:opacity-30 disabled:cursor-not-allowed focus-ring" aria-label="发送消息">
                <Send className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        <div className="flex items-center justify-between mt-2 px-1">
          <p className="text-xs text-content-subtle">AI 生成代码仅供参考，请根据实际需求调整</p>
          {messages.length > 0 && (
            <button onClick={onSwitchToPreview} className="flex items-center gap-1.5 text-xs text-primary hover:text-primary-hover transition-colors">
              <Eye className="w-3.5 h-3.5" />查看预览
            </button>
          )}
        </div>
      </div>
    </div>
  )
})

export default ChatArea
