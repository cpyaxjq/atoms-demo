import React, { useState, lazy, Suspense } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  MessageSquare,
  FolderKanban,
  LayoutGrid,
  Sun,
  Moon,
  Github,
  Sparkles,
  ChevronLeft,
  Plus,
  Settings,
} from 'lucide-react'
import { useThemeStore } from '../store/themeStore'
import { useChatStore } from '../store/chatStore'

// 懒加载设置弹窗：仅在用户点击设置时加载
const SettingsModal = lazy(() => import('./SettingsModal'))

const NAV_ITEMS = [
  { id: 'chat', label: 'AI 对话', icon: MessageSquare },
  { id: 'projects', label: '项目管理', icon: FolderKanban },
  { id: 'templates', label: '模板画廊', icon: LayoutGrid },
]

export default function Sidebar({ activeView, setActiveView, collapsed, setCollapsed, onNewChat, isMobile, onNavigate }) {
  const { theme, toggleTheme } = useThemeStore()
  const { messages } = useChatStore()
  const [settingsOpen, setSettingsOpen] = useState(false)

  // 移动端：切换导航后自动收起抽屉
  const handleNav = (id) => {
    setActiveView(id)
    if (isMobile) onNavigate?.()
  }

  return (
    <React.Fragment>
    <motion.aside
      initial={false}
      animate={isMobile ? { x: collapsed ? '-100%' : 0 } : { width: collapsed ? 64 : 280 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
      style={isMobile ? { width: 280 } : undefined}
      className={`flex flex-col h-full border-r border-border bg-surface shrink-0 overflow-hidden ${
        isMobile ? 'fixed top-0 left-0 z-50 shadow-2xl' : 'relative'
      }`}
    >
      {/* Logo */}
      <div className="flex items-center gap-3 px-4 h-14 border-b border-border shrink-0">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary to-accent flex items-center justify-center shrink-0 shadow-glow-sm">
          <Sparkles className="w-5 h-5 text-white" />
        </div>
        <AnimatePresence>
          {!collapsed && (
            <motion.div
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              className="flex-1 overflow-hidden"
            >
              <h1 className="text-lg font-bold gradient-text leading-none">Atoms Demo</h1>
              <p className="text-xs text-content-muted mt-0.5">AI 代码生成平台</p>
            </motion.div>
          )}
        </AnimatePresence>
        {/* 移动端抽屉关闭按钮 */}
        {isMobile && (
          <button
            onClick={() => setCollapsed(true)}
            className="ml-auto p-1.5 rounded-lg text-content-subtle hover:bg-surface-hover hover:text-content transition-colors"
            title="关闭菜单"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* New Chat Button */}
      <div className="p-3 shrink-0">
        <button
          onClick={onNewChat}
          aria-label="新建对话"
          className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-lg bg-gradient-to-r from-primary to-accent text-white font-medium text-sm hover:opacity-90 transition-opacity focus-ring shadow-glow-sm ${
            collapsed ? 'justify-center' : ''
          }`}
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
          {!collapsed && <span>新建对话</span>}
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 space-y-1.5 overflow-y-auto py-1" aria-label="主导航">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const isActive = activeView === item.id
          return (
            <button
              key={item.id}
              onClick={() => handleNav(item.id)}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all focus-ring ${
                isActive
                  ? 'bg-surface-active text-primary'
                  : 'text-content-muted hover:bg-surface-hover hover:text-content'
              } ${collapsed ? 'justify-center' : ''}`}
            >
              <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'text-primary' : ''}`} aria-hidden="true" />
              {!collapsed && <span>{item.label}</span>}
              {!collapsed && isActive && (
                <motion.div
                  layoutId="activeIndicator"
                  className="ml-auto w-1.5 h-1.5 rounded-full bg-primary"
                />
              )}
            </button>
          )
        })}

        {/* Chat history (collapsible) */}
        {!collapsed && messages.length > 0 && activeView === 'chat' && (
          <div className="pt-4">
            <p className="px-3 text-xs font-semibold text-content-subtle uppercase tracking-wider mb-2">
              当前对话
            </p>
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {messages.slice(-5).map((msg) => (
                <div
                  key={msg.id}
                  className="px-3 py-2 rounded-lg text-xs text-content-muted hover:bg-surface-hover cursor-default truncate"
                >
                  {msg.role === 'user' ? '🧑 ' : '🤖 '}
                  {msg.content.slice(0, 40) || '...'}
                </div>
              ))}
            </div>
          </div>
        )}
      </nav>

      {/* Bottom: Theme toggle + links */}
      <div className="p-3 border-t border-border space-y-1 shrink-0">
        <button
          onClick={() => setSettingsOpen(true)}
          aria-label="模型设置"
          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-content-muted hover:bg-surface-hover hover:text-content transition-all focus-ring ${
            collapsed ? 'justify-center' : ''
          }`}
        >
          <Settings className="w-5 h-5" aria-hidden="true" />
          {!collapsed && <span>模型设置</span>}
        </button>

        <button
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'}
          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-content-muted hover:bg-surface-hover hover:text-content transition-all focus-ring ${
            collapsed ? 'justify-center' : ''
          }`}
        >
          {theme === 'dark' ? <Sun className="w-5 h-5" aria-hidden="true" /> : <Moon className="w-5 h-5" aria-hidden="true" />}
          {!collapsed && <span>{theme === 'dark' ? '浅色模式' : '深色模式'}</span>}
        </button>

        <a
          href="https://github.com/cpyaxjq/atoms-demo"
          target="_blank"
          rel="noopener noreferrer"
          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-content-muted hover:bg-surface-hover hover:text-content transition-all ${
            collapsed ? 'justify-center' : ''
          }`}
        >
          <Github className="w-5 h-5" />
          {!collapsed && <span>GitHub</span>}
        </a>

        {!isMobile && (
          <button
            onClick={() => setCollapsed(!collapsed)}
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-content-subtle hover:bg-surface-hover transition-all ${
              collapsed ? 'justify-center' : ''
            }`}
          >
            <ChevronLeft className={`w-4 h-4 transition-transform ${collapsed ? 'rotate-180' : ''}`} />
            {!collapsed && <span>收起侧栏</span>}
          </button>
        )}
      </div>
    </motion.aside>

      <Suspense fallback={null}>
        <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      </Suspense>
    </React.Fragment>
  )
}
