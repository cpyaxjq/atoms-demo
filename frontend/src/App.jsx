import React, { useState, useEffect, useCallback, useRef, Suspense, lazy } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Code2, Eye, Columns2, Maximize2, PanelLeftOpen, MessageSquare, Menu, Sparkles } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import Sidebar from './components/Sidebar'
import ChatArea from './components/ChatArea'
import EditorPanel from './components/EditorPanel'
import PreviewArea from './components/PreviewArea'
import SplitPane from './components/SplitPane'
import VersionHistory from './components/VersionHistory'
import { useThemeStore } from './store/themeStore'
import { useChatStore } from './store/chatStore'
import { useEditorStore } from './store/editorStore'
import { useGenerationStore } from './store/generationStore'
import { useProjectStore } from './store/projectStore'
import { projectApi } from './api/client'
import { generateFallbackCode } from './utils/fallbackCode'

// 路由级懒加载：非首屏视图按需加载，减小首屏 JS 体积
const ProjectPanel = lazy(() => import('./components/ProjectPanel'))
const TemplateGallery = lazy(() => import('./components/TemplateGallery'))

// 懒加载 fallback：轻量内联加载指示器
const LazyFallback = () => (
  <div className="flex items-center justify-center h-full">
    <div className="loading-dots"><span></span><span></span><span></span></div>
  </div>
)

// Split pane layout modes for the chat view
const LAYOUT_MODES = {
  'split': { chat: 1, editor: 1, preview: 1 },
  'chat-only': { chat: 1, editor: 0, preview: 0 },
  'editor-preview': { chat: 0, editor: 1, preview: 1 },
  'preview-only': { chat: 0, editor: 0, preview: 1 },
}

// Initial panel sizes for split mode — optimized for better preview space
const DEFAULT_SIZES = [28, 32, 40]

function ChatView({ layoutMode, setLayoutMode, onNewChat }) {
  const { messages, clearMessages, loadFromProject, currentProjectId } = useChatStore()
  const { setFiles } = useEditorStore()
  const { createProject, setCurrentProject, currentProject } = useProjectStore()

  // Panel state
  const [panelSizes, setPanelSizes] = useState(DEFAULT_SIZES)
  const [chatCollapsed, setChatCollapsed] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [isNarrow, setIsNarrow] = useState(false)
  const chatRef = useRef(null)

  // Detect narrow screen
  useEffect(() => {
    const checkNarrow = () => setIsNarrow(window.innerWidth <= 768)
    checkNarrow()
    window.addEventListener('resize', checkNarrow)
    return () => window.removeEventListener('resize', checkNarrow)
  }, [])

  // 从预览区「重试 / 示例」触发：切回分屏并调用对话区发送
  const handleRequestGenerate = useCallback((prompt) => {
    if (!prompt) return
    setLayoutMode('split')
    setTimeout(() => { chatRef.current?.send(prompt) }, 60)
  }, [setLayoutMode])

  const handleNewChat = () => {
    clearMessages()
    onNewChat?.()
  }

  // 「新建对话」全局清理：中止进行中的生成流、重置生成状态与编辑器，
  // 否则残留的 streaming 状态/大 HTML 会在面板重挂载时偶发黑屏。
  const resetWorkspace = () => {
    useGenerationStore.getState().reset()
    setFiles([{ name: 'index.html', language: 'html', content: '' }])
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

  const projectId = currentProjectId || currentProject?.id

  // Build panels for SplitPane
  const panels = []
  const collapsibleFlags = []
  const collapsedFlags = []

  if (hasChat) {
    panels.push(
      <div className="h-full border-r border-border overflow-hidden">
        <ChatArea
          ref={chatRef}
          onCodeGenerated={handleCodeGenerated}
          onSwitchToPreview={() => setLayoutMode('preview-only')}
          onToggleHistory={() => setShowHistory(!showHistory)}
          onToggleCollapse={() => setChatCollapsed(!chatCollapsed)}
          isCollapsed={chatCollapsed}
        />
      </div>
    )
    collapsibleFlags.push(true)
    collapsedFlags.push(chatCollapsed)
  }
  if (hasEditor) {
    panels.push(
      <div className="h-full border-r border-border overflow-hidden">
        <EditorPanel />
      </div>
    )
    collapsibleFlags.push(false)
    collapsedFlags.push(false)
  }
  if (hasPreview) {
    panels.push(
      <div className="h-full overflow-hidden">
        <PreviewArea onRequestGenerate={handleRequestGenerate} />
      </div>
    )
    collapsibleFlags.push(false)
    collapsedFlags.push(false)
  }

  // Handle collapse toggle from SplitPane
  const handleCollapse = (idx) => {
    if (hasChat && idx === 0) {
      setChatCollapsed(!chatCollapsed)
    }
  }

  // Calculate sizes based on layout mode
  const getSizesForLayout = () => {
    if (layoutMode === 'split') {
      const sizes = []
      if (hasChat) sizes.push(panelSizes[0] || 30)
      if (hasEditor) sizes.push(panelSizes[1] || 35)
      if (hasPreview) sizes.push(panelSizes[2] || 35)
      return sizes
    }
    if (layoutMode === 'editor-preview') return [50, 50]
    if (layoutMode === 'chat-only') return [100]
    if (layoutMode === 'preview-only') return [100]
    return DEFAULT_SIZES
  }

  const currentSizes = getSizesForLayout()

  return (
    <div className="flex flex-col h-full relative">
      {/* Layout toolbar */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-border shrink-0 bg-surface">
        <div className="flex items-center gap-1">
          {/* Expand chat button when collapsed */}
          {hasChat && chatCollapsed && (
            <button
              onClick={() => setChatCollapsed(false)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-primary hover:bg-surface-hover transition-all focus-ring"
              title="展开对话栏"
              aria-label="展开对话栏"
            >
              <PanelLeftOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>对话</span>
            </button>
          )}
          <LayoutButton active={layoutMode === 'chat-only'} onClick={() => { setLayoutMode('chat-only'); setChatCollapsed(false) }} icon={MessageSquare} label="对话" />
          <LayoutButton active={layoutMode === 'split'} onClick={() => { setLayoutMode('split'); setChatCollapsed(false) }} icon={Columns2} label="分屏" />
          <LayoutButton active={layoutMode === 'editor-preview'} onClick={() => setLayoutMode('editor-preview')} icon={Code2} label="编辑+预览" />
          <LayoutButton active={layoutMode === 'preview-only'} onClick={() => setLayoutMode('preview-only')} icon={Eye} label="预览" />
          {/* sr-only 状态描述，供屏幕阅读器 */}
          <span className="sr-only" role="status" aria-live="polite">
            当前布局模式: {layoutMode}
          </span>
        </div>
        <div className="flex items-center gap-3">
          {/* Model indicator */}
          {projectId && (
            <span className="text-xs text-content-subtle hidden sm:inline tabular-nums">
              项目 #{String(projectId).slice(-6)}
            </span>
          )}
          <span className="text-xs text-content-subtle hidden xs:inline">
            {messages.length > 0 ? `${messages.length} 条消息` : 'Atoms Demo · AI代码生成'}
          </span>
        </div>
      </div>

      {/* Content area */}
      <div className="flex-1 overflow-hidden relative">
        {isNarrow && panels.length > 1 ? (
          /* Narrow screen: ALWAYS stack panels with tabs, regardless of the
             selected layout mode. Previously only 'split' used the stacked
             layout, so editor-preview / preview-only on a 375px screen still
             rendered a draggable SplitPane that was barely usable. */
          <NarrowStackLayout
            panels={panels}
            hasChat={hasChat}
            hasEditor={hasEditor}
            hasPreview={hasPreview}
            chatCollapsed={chatCollapsed}
          />
        ) : panels.length > 1 ? (
          /* Normal: use SplitPane with draggable dividers */
          <SplitPane
            sizes={currentSizes}
            minSizes={panels.map((_, i) => i === 0 && hasChat ? 15 : 15)}
            onResize={layoutMode === 'split' ? setPanelSizes : undefined}
            collapsible={collapsibleFlags}
            collapsed={collapsedFlags}
            onCollapse={handleCollapse}
          >
            {panels}
          </SplitPane>
        ) : (
          /* Single panel */
          <div className="h-full">{panels[0]}</div>
        )}

        {/* Version History panel (slide-in overlay) */}
        <AnimatePresence>
          {showHistory && projectId && (
            <Suspense fallback={<LazyFallback />}>
              <VersionHistory
                projectId={projectId}
                onClose={() => setShowHistory(false)}
                onRestore={() => {
                  // Optionally close history after restore
                  // setShowHistory(false)
                }}
              />
            </Suspense>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

// Narrow screen layout: tab-based stacking
function NarrowStackLayout({ panels, hasChat, hasEditor, hasPreview, chatCollapsed }) {
  const [activeTab, setActiveTab] = useState(0)

  const tabs = []
  if (hasChat && !chatCollapsed) tabs.push({ label: '对话', icon: MessageSquare, idx: 0 })
  if (hasEditor) tabs.push({ label: '编辑', icon: Code2, idx: 1 })
  if (hasPreview) tabs.push({ label: '预览', icon: Eye, idx: 2 })

  const visiblePanels = []
  if (hasChat && !chatCollapsed) visiblePanels.push(panels[0])
  if (hasEditor) visiblePanels.push(panels[1])
  if (hasPreview) visiblePanels.push(panels[2])

  // 防御性：确保 activeTab 不越界（面板动态增减时）
  const safeTab = Math.min(activeTab, tabs.length - 1)

  // 面板数量变化时自动修正 tab 索引
  useEffect(() => {
    if (activeTab > tabs.length - 1) setActiveTab(0)
  }, [tabs.length, activeTab])

  return (
    <div className="flex flex-col h-full">
      {/* Tab bar */}
      <div className="flex items-center border-b border-border bg-surface shrink-0" role="tablist">
        {tabs.map((tab, i) => {
          const Icon = tab.icon
          return (
            <button
              key={i}
              onClick={() => setActiveTab(i)}
              role="tab"
              aria-selected={safeTab === i}
              aria-label={tab.label}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium transition-colors touch-manipulation ${
                safeTab === i ? 'text-primary border-b-2 border-primary' : 'text-content-muted hover:text-content'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              {tab.label}
            </button>
          )
        })}
      </div>
      {/* Active panel */}
      <div className="flex-1 overflow-hidden" role="tabpanel">
        {visiblePanels[safeTab]}
      </div>
    </div>
  )
}

function LayoutButton({ active, onClick, icon: Icon, label }) {
  return (
    <button onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all focus-ring ${
        active ? 'bg-surface-active text-primary' : 'text-content-muted hover:bg-surface-hover hover:text-content'}`}>
      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
      <span className="hidden sm:inline">{label}</span>
    </button>
  )
}

export default function App() {
  const [activeView, setActiveView] = useState('chat')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [layoutMode, setLayoutMode] = useState('split')
  const [searchParams, setSearchParams] = useSearchParams()
  const { initTheme } = useThemeStore()
  const { setFiles } = useEditorStore()
  const { createProject, setCurrentProject, currentProject } = useProjectStore()
  const [sessionLoaded, setSessionLoaded] = useState(false)
  const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' && window.innerWidth <= 768)

  useEffect(() => { initTheme() }, [initTheme])

  // 响应式：监听窗口宽度，移动端侧栏默认收起为抽屉
  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 768)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  useEffect(() => { if (isMobile) setSidebarCollapsed(true) }, [isMobile])

  // Session recovery: load project from ?project=<id> URL parameter
  useEffect(() => {
    if (sessionLoaded) return
    const projectId = searchParams.get('project')
    if (projectId) {
      setSessionLoaded(true)
      // Load project data
      projectApi.get(projectId)
        .then((project) => {
          // Set current project
          setCurrentProject(project)
          useChatStore.getState().setCurrentProjectId(project.id)

          // Load chat history into chatStore
          useChatStore.getState().loadFromProject(project)

          // Load code into editor
          if (project.generatedCode) {
            setFiles([{ name: 'index.html', language: 'html', content: project.generatedCode }])
          }

          // Switch to chat view with editor+preview layout
          setActiveView('chat')
          setLayoutMode('split')
        })
        .catch((err) => {
          console.error('Failed to load project from URL:', err)
          // Fallback: try localStorage
          const local = JSON.parse(localStorage.getItem('atoms-projects') || '[]')
          const localProject = local.find((p) => p.id === projectId)
          if (localProject) {
            setCurrentProject(localProject)
            useChatStore.getState().setCurrentProjectId(localProject.id)
            useChatStore.getState().loadFromProject(localProject)
            if (localProject.generatedCode) {
              setFiles([{ name: 'index.html', language: 'html', content: localProject.generatedCode }])
            }
            setActiveView('chat')
            setLayoutMode('split')
          }
        })
    } else {
      setSessionLoaded(true)
    }
  }, [searchParams, sessionLoaded, setCurrentProject, setFiles])

  // Update URL when project changes
  const updateProjectUrl = useCallback((projectId) => {
    if (projectId) {
      setSearchParams({ project: projectId }, { replace: true })
    } else {
      // Remove project param if no current project
      const newParams = new URLSearchParams(searchParams)
      newParams.delete('project')
      setSearchParams(newParams, { replace: true })
    }
  }, [searchParams, setSearchParams])

  // Watch for current project changes and update URL
  useEffect(() => {
    if (currentProject?.id) {
      updateProjectUrl(currentProject.id)
    }
  }, [currentProject?.id, updateProjectUrl])

  const handleNewChat = () => {
    setActiveView('chat')
    setLayoutMode('split')
    // Clear URL project param
    const newParams = new URLSearchParams(searchParams)
    newParams.delete('project')
    setSearchParams(newParams, { replace: true })
    // Clear stores
    useChatStore.getState().clearMessages()
    useChatStore.getState().setCurrentProjectId(null)
    setCurrentProject(null)
    // 重置生成状态和编辑器（原 resetWorkspace 逻辑内联，修复作用域 bug）
    useGenerationStore.getState().reset()
    setFiles([{ name: 'index.html', language: 'html', content: '' }])
  }

  const handleUseTemplate = async (template) => {
    // Real generation: route the template prompt through the same SSE flow
    // as a normal chat message, instead of generating a fake local page.
    // This produces a genuine LLM-built app, persists a version, and shows
    // streaming progress / preview like any other generation.
    setActiveView('chat')
    setLayoutMode('split')
    // NOTE: do NOT pre-add the user message here — ChatArea.handleSend adds
    // it itself, otherwise the prompt would appear twice.
    // Ensure ChatArea is mounted before calling its imperative send (it may be
    // unmounted in preview-only layouts). Small delay + retry for safety.
    setTimeout(() => {
      if (chatRef.current?.send) {
        chatRef.current.send(template.prompt)
      } else {
        // Fallback: ChatArea not mounted yet — retry once after a tick.
        setTimeout(() => chatRef.current?.send?.(template.prompt), 150)
      }
    }, 80)
  }

  const handleOpenProject = (project) => {
    setActiveView('chat')
    setLayoutMode('split')
    // Switching projects mid-stream must abort the in-flight SSE and reset
    // generation state, otherwise the old stream keeps writing messages /
    // overwriting code into the newly opened project (state bleed).
    useChatStore.getState().abortStream?.()
    useGenerationStore.getState().reset()
    useChatStore.getState().setStreaming?.(false)
    useChatStore.getState().setStreamContent?.('')
    // Load project into chat store for session recovery
    useChatStore.getState().loadFromProject(project)
    // Load code into editor
    if (project.generatedCode) {
      setFiles([{ name: 'index.html', language: 'html', content: project.generatedCode }])
    }
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-surface text-content">
      <Sidebar
        activeView={activeView}
        setActiveView={setActiveView}
        collapsed={sidebarCollapsed}
        setCollapsed={setSidebarCollapsed}
        onNewChat={handleNewChat}
        isMobile={isMobile}
        onNavigate={() => setSidebarCollapsed(true)}
      />

      {/* 移动端抽屉遮罩 */}
      {isMobile && !sidebarCollapsed && (
        <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm" onClick={() => setSidebarCollapsed(true)} aria-hidden="true" />
      )}

      <main className="flex-1 min-w-0 overflow-hidden relative flex flex-col">
        {/* 移动端顶栏：汉堡菜单 + 品牌 */}
        {isMobile && (
          <div className="flex items-center gap-2 px-2 h-12 border-b border-border bg-surface shrink-0">
            <button
              onClick={() => setSidebarCollapsed(false)}
              className="p-2 rounded-lg text-content-muted hover:bg-surface-hover hover:text-content transition-colors"
              title="打开菜单"
              aria-label="打开菜单"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-primary to-accent flex items-center justify-center shadow-glow-sm">
                <Sparkles className="w-4 h-4 text-white" />
              </div>
              <span className="text-sm font-semibold gradient-text">Atoms Demo</span>
            </div>
          </div>
        )}

        <div className="flex-1 min-h-0 relative">
          {/* 不用 mode="wait":exit 动画被 layoutId 共享动画打断时会卡住,
              两个视图同时离场 -> 内容区整块空白(偶现黑屏的根因)。
              改为直接挂载新视图+淡入,离场视图立即卸载,绝不留空。 */}
          {activeView === 'chat' && (
            <motion.div key="chat" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }} className="absolute inset-0">
              <ChatView layoutMode={layoutMode} setLayoutMode={setLayoutMode} onNewChat={handleNewChat} />
            </motion.div>
          )}
          {activeView === 'projects' && (
            <motion.div key="projects" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }} className="absolute inset-0">
              <Suspense fallback={<LazyFallback />}>
                <ProjectPanel onOpenProject={handleOpenProject} />
              </Suspense>
            </motion.div>
          )}
          {activeView === 'templates' && (
            <motion.div key="templates" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }} className="absolute inset-0">
              <Suspense fallback={<LazyFallback />}>
                <TemplateGallery onUseTemplate={handleUseTemplate} />
              </Suspense>
            </motion.div>
          )}
        </div>
      </main>
    </div>
  )
}
