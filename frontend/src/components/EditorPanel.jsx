import React, { useEffect, useMemo, useState } from 'react'
import Editor from '@monaco-editor/react'
import { Files, PanelLeftOpen, FileCode2, Eye } from 'lucide-react'
import FileTree from './FileTree'
import { useFileTreeStore } from '../store/fileTreeStore'
import { useProjectStore } from '../store/projectStore'
import { useChatStore } from '../store/chatStore'
import { useGenerationStore } from '../store/generationStore'
import { useThemeStore } from '../store/themeStore'
import { useEditorStore } from '../store/editorStore'
import { guessLanguageFromPath } from '../api/client'

/**
 * 文件内容只读视图（独立于 editorStore，绝不覆盖运行预览所需的单文件 HTML）。
 * 展示 fileTreeStore.contents[activePath]；点击文件树节点切换。
 */
function FileViewer() {
  const { tree, activePath, contents, loading, setContent } = useFileTreeStore()
  const { theme } = useThemeStore()
  const { setFiles } = useEditorStore()

  const meta = tree.find((t) => t.path === activePath)
  const language = meta?.language || guessLanguageFromPath(activePath)
  const content = contents[activePath]
  const isLoadingFile = content === undefined && !!activePath

  const handleEditorChange = (value) => {
    if (activePath && value !== undefined) {
      setContent(activePath, value)
      // Sync to editorStore for preview update
      setFiles([{ name: 'index.html', language: 'html', content: value }])
    }
  }

  return (
    <div className="flex flex-col h-full bg-surface">
      {/* 当前文件路径栏 */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-surface-hover shrink-0">
        <FileCode2 className="w-3.5 h-3.5 text-content-muted shrink-0" />
        <span className="text-xs text-content-muted truncate">{activePath || '未选择文件'}</span>
        <span className="ml-auto flex items-center gap-1 text-[11px] text-green-500 shrink-0">
          <Eye className="w-3 h-3" />可编辑·实时预览
        </span>
      </div>

      {/* 编辑器 / 占位 */}
      <div className="flex-1 overflow-hidden">
        {isLoadingFile || loading ? (
          <div className="flex items-center justify-center h-full text-content-muted text-sm">加载文件内容…</div>
        ) : content !== undefined ? (
          <Editor
            height="100%"
            language={language}
            value={content}
            onChange={handleEditorChange}
            theme={theme === 'dark' ? 'vs-dark' : 'light'}
            loading={<div className="flex items-center justify-center h-full text-content-muted">加载编辑器…</div>}
            options={{
              readOnly: false,
              fontSize: 13,
              fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
              fontLigatures: true,
              minimap: { enabled: true, maxColumn: 80 },
              scrollBeyondLastLine: false,
              automaticLayout: true,
              tabSize: 2,
              wordWrap: 'on',
              lineNumbers: 'on',
              renderLineHighlight: 'all',
              cursorBlinking: 'smooth',
              smoothScrolling: true,
              padding: { top: 12, bottom: 12 },
              scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
            }}
          />
        ) : (
          <div className="flex items-center justify-center h-full text-content-muted">
            <div className="text-center">
              <FileCode2 className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p className="text-sm">选择左侧文件查看内容</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * 编辑器容器：左侧「文件树」+ 右侧文件内容只读视图。
 * - 桌面：文件树可折叠（收起后留一条窄栏可重新展开）
 * - 窄屏（<=768）：文件树改为抽屉（左上角「文件」按钮唤起）
 * - 生成完成 / 切换项目时自动刷新文件树并选中 index.html
 */
export default function EditorPanel() {
  const projectId =
    useProjectStore((s) => s.currentProject?.id) || useChatStore((s) => s.currentProjectId)
  const genStatus = useGenerationStore((s) => s.status)
  const loadTree = useFileTreeStore((s) => s.loadTree)
  const count = useFileTreeStore((s) => s.count)

  const [treeOpen, setTreeOpen] = useState(true)
  const [isNarrow, setIsNarrow] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)

  // 监听窄屏
  useEffect(() => {
    const check = () => setIsNarrow(window.innerWidth <= 768)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  // 项目变化时加载文件树
  useEffect(() => {
    loadTree(projectId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId])

  // 生成完成后自动刷新文件树并选中 index.html
  useEffect(() => {
    if (genStatus === 'success') {
      const pid = projectId || useChatStore.getState().currentProjectId
      loadTree(pid)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [genStatus])

  // ===== 窄屏：文件树抽屉 =====
  if (isNarrow) {
    return (
      <div className="flex flex-col h-full relative bg-surface">
        <div className="flex items-center gap-2 px-3 py-2 border-b border-border shrink-0">
          <button
            onClick={() => setDrawerOpen(true)}
            className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium text-content-muted hover:text-primary hover:bg-surface-hover transition-colors"
            title="打开文件树"
          >
            <Files className="w-4 h-4" />
            文件
            <span className="text-content-subtle">({count})</span>
          </button>
        </div>
        <div className="flex-1 min-h-0">
          <FileViewer />
        </div>
        {drawerOpen && (
          <div className="absolute inset-0 z-30 flex">
            <div className="w-64 max-w-[82%] h-full bg-surface border-r border-border shadow-xl">
              <FileTree onClose={() => setDrawerOpen(false)} />
            </div>
            <div className="flex-1 bg-black/40" onClick={() => setDrawerOpen(false)} />
          </div>
        )}
      </div>
    )
  }

  // ===== 桌面：文件树侧栏 + 文件视图 =====
  return (
    <div className="flex h-full bg-surface">
      {treeOpen ? (
        <div className="w-56 shrink-0 h-full border-r border-border">
          <FileTree onClose={() => setTreeOpen(false)} />
        </div>
      ) : (
        <div className="w-8 shrink-0 h-full border-r border-border flex flex-col items-center py-2">
          <button
            onClick={() => setTreeOpen(true)}
            className="p-1.5 rounded-lg text-content-muted hover:text-primary hover:bg-surface-hover transition-colors"
            title="展开文件树"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        </div>
      )}
      <div className="flex-1 min-w-0 h-full">
        <FileViewer />
      </div>
    </div>
  )
}
