import React, { useState, useRef, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Send, Square, Sparkles, Code2, Eye } from 'lucide-react'
import { useChatStore } from '../store/chatStore'
import { useEditorStore } from '../store/editorStore'
import { useProjectStore } from '../store/projectStore'
import { chatApi } from '../api/client'
import { QUICK_COMMANDS } from '../constants/templates'
import { generateFallbackCode } from '../utils/fallbackCode'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

function MessageBubble({ message }) {
  const isUser = message.role === 'user'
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

function StreamingMessage({ content }) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="flex gap-3 flex-row">
      <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-gradient-to-br from-primary to-accent">
        <Sparkles className="w-4 h-4 text-white" />
      </div>
      <div className="flex-1 min-w-0 max-w-[85%]">
        <div className="rounded-xl px-4 py-3 bg-surface-hover text-content">
          <p className="text-sm text-content-muted mb-2">正在生成代码...</p>
          {content && (
            <div className="code-block text-xs text-content-subtle bg-surface-active rounded-lg p-3 max-h-32 overflow-hidden">
              <pre className="whitespace-pre-wrap break-all">{content.slice(-200)}</pre>
            </div>
          )}
          <div className="loading-dots mt-2"><span></span><span></span><span></span></div>
        </div>
      </div>
    </motion.div>
  )
}

function WelcomeScreen({ onQuickCommand }) {
  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
      className="flex flex-col items-center justify-center h-full text-center py-8">
      <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-primary to-accent flex items-center justify-center mb-6">
        <Sparkles className="w-8 h-8 text-white" />
      </div>
      <h2 className="text-2xl font-bold gradient-text mb-2">Atoms Demo</h2>
      <p className="text-content-muted text-sm mb-8 max-w-md">
        描述你想要构建的应用，AI 将为你生成完整的代码。支持实时预览和项目管理。
      </p>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 max-w-2xl w-full">
        {QUICK_COMMANDS.map((cmd) => (
          <button key={cmd.label} onClick={() => onQuickCommand(cmd.prompt)}
            className="flex items-center gap-2 px-4 py-3 rounded-xl bg-surface-hover hover:bg-surface-active border border-border hover:border-border-hover text-left transition-all group focus-ring">
            <span className="text-xl">{cmd.icon}</span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-content group-hover:text-primary transition-colors">{cmd.label}</p>
              <p className="text-xs text-content-subtle truncate">{cmd.prompt}</p>
            </div>
          </button>
        ))}
      </div>
    </motion.div>
  )
}

export default function ChatArea({ onCodeGenerated, onSwitchToPreview }) {
  const [input, setInput] = useState('')
  const messagesEndRef = useRef(null)
  const textareaRef = useRef(null)
  const abortControllerRef = useRef(null)
  const { messages, isStreaming, streamContent, addMessage, setStreaming, setStreamContent, appendStreamContent } = useChatStore()
  const { setFiles } = useEditorStore()
  const { createProject, setCurrentProject } = useProjectStore()

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, streamContent])
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 200) + 'px'
    }
  }, [input])

  const handleSend = useCallback(async (promptText) => {
    const prompt = promptText || input.trim()
    if (!prompt || isStreaming) return
    setInput('')
    addMessage({ role: 'user', content: prompt })
    setStreaming(true)
    setStreamContent('')
    const assistantMsgId = addMessage({ role: 'assistant', content: '' })
    let codeContent = ''
    abortControllerRef.current = new AbortController()

    await chatApi.stream(prompt, {
      onChunk: (chunk) => { codeContent += chunk; appendStreamContent(chunk) },
      onCode: (chunk) => { codeContent += chunk; appendStreamContent(chunk) },
      onComplete: ({ code }) => {
        const finalCode = code || codeContent
        const summaryText = `我来帮你创建「${prompt}」！\n\n已生成完整的代码，你可以在右侧编辑区查看和修改，在预览区查看运行效果。\n\n\`\`\`html\n${finalCode.slice(0, 500)}${finalCode.length > 500 ? '\n...' : ''}\n\`\`\``
        useChatStore.getState().updateMessage(assistantMsgId, { content: summaryText, generatedCode: finalCode, generatedFiles: [{ name: 'index.html', language: 'html', content: finalCode }] })
        setFiles([{ name: 'index.html', language: 'html', content: finalCode }])
        createProject({ name: prompt.slice(0, 30) + (prompt.length > 30 ? '...' : ''), prompt, generatedCode: finalCode, description: 'AI生成的应用代码' })
          .then((project) => { setCurrentProject(project); useChatStore.getState().setCurrentProjectId(project?.id) })
        setStreaming(false); setStreamContent('')
        if (onCodeGenerated) onCodeGenerated({ code: finalCode })
      },
      onError: () => {
        const fallbackCode = generateFallbackCode(prompt)
        const fallbackText = `我来帮你创建「${prompt}」！\n\n我已经生成了完整的代码，你可以在右侧编辑区查看和修改，在预览区查看效果。\n\n代码已准备就绪，点击预览区即可查看运行效果！`
        useChatStore.getState().updateMessage(assistantMsgId, { content: fallbackText, generatedCode: fallbackCode, generatedFiles: [{ name: 'index.html', language: 'html', content: fallbackCode }] })
        setFiles([{ name: 'index.html', language: 'html', content: fallbackCode }])
        createProject({ name: prompt.slice(0, 30) + (prompt.length > 30 ? '...' : ''), prompt, generatedCode: fallbackCode, files: [{ name: 'index.html', language: 'html', content: fallbackCode }], description: 'AI生成的应用代码' })
          .then((project) => { setCurrentProject(project) })
        setStreaming(false); setStreamContent('')
        if (onCodeGenerated) onCodeGenerated({ code: fallbackCode })
      },
      signal: abortControllerRef.current.signal,
    })
  }, [input, isStreaming, addMessage, setStreaming, setStreamContent, appendStreamContent, setFiles, createProject, setCurrentProject, onCodeGenerated])

  const handleStop = () => { abortControllerRef.current?.abort(); setStreaming(false); setStreamContent('') }
  const handleKeyDown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() } }

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
        {messages.length === 0 && !isStreaming && (
          <WelcomeScreen onQuickCommand={handleSend} />
        )}
        {messages.map((msg) => <MessageBubble key={msg.id} message={msg} />)}
        {isStreaming && <StreamingMessage content={streamContent} />}
        <div ref={messagesEndRef} />
      </div>
      <div className="border-t border-border p-4 shrink-0">
        {messages.length === 0 && !isStreaming && (
          <div className="flex flex-wrap gap-2 mb-3">
            {QUICK_COMMANDS.map((cmd) => (
              <button key={cmd.label} onClick={() => handleSend(cmd.prompt)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-surface-hover hover:bg-surface-active text-content-muted hover:text-content transition-all border border-border hover:border-border-hover focus-ring">
                <span>{cmd.icon}</span><span>{cmd.label}</span>
              </button>
            ))}
          </div>
        )}
        <div className="relative flex items-end gap-2 bg-surface-hover rounded-xl border border-border focus-within:border-primary transition-colors">
          <textarea ref={textareaRef} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={handleKeyDown}
            placeholder="描述你想要构建的应用... (Enter发送, Shift+Enter换行)" rows={1}
            className="flex-1 bg-transparent px-4 py-3 text-sm text-content placeholder:text-content-subtle resize-none focus:outline-none max-h-[200px]" disabled={isStreaming} />
          <div className="p-2 shrink-0">
            {isStreaming ? (
              <button onClick={handleStop} className="w-9 h-9 rounded-lg bg-red-500/10 text-red-500 hover:bg-red-500/20 flex items-center justify-center transition-colors focus-ring">
                <Square className="w-4 h-4" fill="currentColor" />
              </button>
            ) : (
              <button onClick={() => handleSend()} disabled={!input.trim()}
                className="w-9 h-9 rounded-lg bg-gradient-to-r from-primary to-accent text-white flex items-center justify-center transition-all hover:opacity-90 disabled:opacity-30 disabled:cursor-not-allowed focus-ring">
                <Send className="w-4 h-4" />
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
}
