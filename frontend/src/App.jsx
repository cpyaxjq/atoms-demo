import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Code2, Eye, Columns2, Maximize2 } from 'lucide-react'
import Sidebar from './components/Sidebar'
import ChatArea from './components/ChatArea'
import CodeEditor from './components/CodeEditor'
import PreviewArea from './components/PreviewArea'
import ProjectPanel from './components/ProjectPanel'
import TemplateGallery from './components/TemplateGallery'
import { useThemeStore } from './store/themeStore'
import { useChatStore } from './store/chatStore'
import { useEditorStore } from './store/editorStore'
import { useProjectStore } from './store/projectStore'
import { generateFallbackCode } from './utils/fallbackCode'

// Split pane layout modes for the chat view
const LAYOUT_MODES = {
  'split': { chat: 1, editor: 1, preview: 1 },
  'chat-only': { chat: 1, editor: 0, preview: 0 },
  'editor-preview': { chat: 0, editor: 1, preview: 1 },
  'preview-only': { chat: 0, editor: 0, preview: 1 },
}

function ChatView({ layoutMode, setLayoutMode, onNewChat }) {
  const { messages, clearMessages } = useChatStore()
  const { setFiles } = useEditorStore()
  const { createProject, setCurrentProject } = useProjectStore()

  const handleNewChat = () => {
    clearMessages()
    onNewChat?.()
  }

  const handleCodeGenerated = ({ code, files }) => {
    if (files?.length > 0) {
      setFiles(files)
    } else if (code) {
      setFiles([{ name: 'index.html', language: 'html', content: code }])
    }
  }

  const layout = LAYOUT_MODES[layoutMode] || LAYOUT_MODES['split']
  const hasChat = layout.chat > 0
  const hasEditor = layout.editor > 0
  const hasPreview = layout.preview > 0

  // Calculate flex values
  const totalWeight = layout.chat + layout.editor + layout.preview
  const chatFlex = (layout.chat / totalWeight) * 100
  const editorFlex = (layout.editor / totalWeight) * 100
  const previewFlex = (layout.preview / totalWeight) * 100

  return (
    <div className="flex flex-col h-full">
      {/* Layout toolbar */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-border shrink-0 bg-surface">
        <div className="flex items-center gap-1">
          <LayoutButton active={layoutMode === 'chat-only'} onClick={() => setLayoutMode('chat-only')} icon={Code2} label="对话" />
          <LayoutButton active={layoutMode === 'split'} onClick={() => setLayoutMode('split')} icon={Columns2} label="分屏" />
          <LayoutButton active={layoutMode === 'editor-preview'} onClick={() => setLayoutMode('editor-preview')} icon={Code2} label="编辑+预览" />
          <LayoutButton active={layoutMode === 'preview-only'} onClick={() => setLayoutMode('preview-only')} icon={Eye} label="预览" />
        </div>
        <div className="text-xs text-content-subtle">
          {messages.length > 0 ? `${messages.length} 条消息` : 'Atoms Demo · AI代码生成'}
        </div>
      </div>

      {/* Content area */}
      <div className="flex-1 flex overflow-hidden">
        {hasChat && (
          <div style={{ flex: `0 0 ${chatFlex}%` }} className="border-r border-border overflow-hidden">
            <ChatArea onCodeGenerated={handleCodeGenerated} onSwitchToPreview={() => setLayoutMode('preview-only')} />
          </div>
        )}
        {hasEditor && (
          <div style={{ flex: `0 0 ${editorFlex}%` }} className="border-r border-border overflow-hidden">
            <CodeEditor />
          </div>
        )}
        {hasPreview && (
          <div style={{ flex: `0 0 ${previewFlex}%` }} className="overflow-hidden">
            <PreviewArea />
          </div>
        )}
      </div>
    </div>
  )
}

function LayoutButton({ active, onClick, icon: Icon, label }) {
  return (
    <button onClick={onClick}
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
        active ? 'bg-surface-active text-primary' : 'text-content-muted hover:bg-surface-hover hover:text-content'}`}>
      <Icon className="w-3.5 h-3.5" />
      <span className="hidden sm:inline">{label}</span>
    </button>
  )
}

export default function App() {
  const [activeView, setActiveView] = useState('chat')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [layoutMode, setLayoutMode] = useState('split')
  const { initTheme } = useThemeStore()
  const { setFiles } = useEditorStore()
  const { createProject, setCurrentProject } = useProjectStore()

  useEffect(() => { initTheme() }, [initTheme])

  const handleNewChat = () => {
    setActiveView('chat')
    setLayoutMode('split')
  }

  const handleUseTemplate = async (template) => {
    // Generate code from template prompt
    const code = generateFallbackCode(template.prompt)
    setFiles([{ name: 'index.html', language: 'html', content: code }])
    // Add a chat message
    useChatStore.getState().addMessage({ role: 'user', content: template.prompt })
    useChatStore.getState().addMessage({ role: 'assistant', content: `已为你加载「${template.name}」模板！\n\n代码已生成，切换到分屏视图查看效果。`, generatedCode: code, generatedFiles: [{ name: 'index.html', language: 'html', content: code }] })
    // Create project
    const project = await createProject({ name: template.name, prompt: template.prompt, generatedCode: code, files: [{ name: 'index.html', language: 'html', content: code }], description: template.description })
    setCurrentProject(project)
    setActiveView('chat')
    setLayoutMode('split')
  }

  const handleOpenProject = (project) => {
    setActiveView('chat')
    setLayoutMode('editor-preview')
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-surface text-content">
      <Sidebar activeView={activeView} setActiveView={setActiveView} collapsed={sidebarCollapsed} setCollapsed={setSidebarCollapsed} onNewChat={handleNewChat} />

      <main className="flex-1 overflow-hidden relative">
        <AnimatePresence mode="wait">
          {activeView === 'chat' && (
            <motion.div key="chat" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="h-full">
              <ChatView layoutMode={layoutMode} setLayoutMode={setLayoutMode} onNewChat={handleNewChat} />
            </motion.div>
          )}
          {activeView === 'projects' && (
            <motion.div key="projects" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="h-full">
              <ProjectPanel onOpenProject={handleOpenProject} />
            </motion.div>
          )}
          {activeView === 'templates' && (
            <motion.div key="templates" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="h-full">
              <TemplateGallery onUseTemplate={handleUseTemplate} />
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  )
}
