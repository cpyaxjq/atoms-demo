import React, { useMemo, useState } from 'react'
import {
  Folder, FolderOpen, ChevronRight, ChevronDown, RefreshCw, X,
  FileCode2, FileJson, FileText, FileImage, File,
} from 'lucide-react'
import { useFileTreeStore } from '../store/fileTreeStore'

// 根据扩展名选择文件图标
function FileIcon({ name, className }) {
  const ext = String(name).split('.').pop().toLowerCase()
  if (['html', 'htm', 'js', 'jsx', 'ts', 'tsx', 'css', 'py', 'sh', 'sql'].includes(ext)) {
    return <FileCode2 className={className} />
  }
  if (['json', 'yml', 'yaml'].includes(ext)) return <FileJson className={className} />
  if (['md', 'markdown', 'txt'].includes(ext)) return <FileText className={className} />
  if (['svg', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'ico'].includes(ext)) return <FileImage className={className} />
  return <File className={className} />
}

// 把扁平路径列表构建成层级结构
// { "styles/main.css", "index.html" } -> { index.html: {type:'file'}, styles: {type:'dir', children:{...}} }
function buildTree(paths) {
  const root = {}
  for (const p of paths) {
    const parts = String(p).split('/').filter(Boolean)
    let node = root
    parts.forEach((part, i) => {
      const isFile = i === parts.length - 1
      if (!node[part]) {
        node[part] = isFile
          ? { type: 'file', name: part, path: p }
          : { type: 'dir', name: part, path: parts.slice(0, i + 1).join('/'), children: {} }
      }
      if (!isFile) node = node[part].children
    })
  }
  return root
}

// 目录优先、再文件，按名称排序
function sortedEntries(node) {
  const entries = Object.values(node)
  return entries.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'dir' ? -1 : 1
    return a.name.localeCompare(b.name, undefined, { numeric: true })
  })
}

function TreeNodes({ node, depth, collapsedDirs, toggleDir, activePath, onOpenFile }) {
  const entries = sortedEntries(node)
  return (
    <>
      {entries.map((entry) => {
        const pad = 8 + depth * 12
        if (entry.type === 'dir') {
          const collapsed = collapsedDirs.has(entry.path)
          return (
            <div key={'dir:' + entry.path}>
              <button
                onClick={() => toggleDir(entry.path)}
                className="w-full flex items-center gap-1 py-1 pr-2 text-xs text-content-muted hover:text-content hover:bg-surface-hover transition-colors text-left"
                style={{ paddingLeft: pad }}
                title={entry.path}
              >
                {collapsed ? <ChevronRight className="w-3 h-3 shrink-0" /> : <ChevronDown className="w-3 h-3 shrink-0" />}
                {collapsed ? <Folder className="w-3.5 h-3.5 shrink-0 text-amber-500/80" /> : <FolderOpen className="w-3.5 h-3.5 shrink-0 text-amber-500/80" />}
                <span className="truncate">{entry.name}</span>
              </button>
              {!collapsed && (
                <TreeNodes
                  node={entry.children}
                  depth={depth + 1}
                  collapsedDirs={collapsedDirs}
                  toggleDir={toggleDir}
                  activePath={activePath}
                  onOpenFile={onOpenFile}
                />
              )}
            </div>
          )
        }
        const active = activePath === entry.path
        return (
          <button
            key={'file:' + entry.path}
            onClick={() => onOpenFile(entry.path)}
            className={`w-full flex items-center gap-1.5 py-1 pr-2 text-xs transition-colors text-left ${
              active
                ? 'bg-primary/10 text-primary font-medium'
                : 'text-content-muted hover:text-content hover:bg-surface-hover'
            }`}
            style={{ paddingLeft: pad + 12 }}
            title={entry.path}
          >
            <FileIcon name={entry.name} className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{entry.name}</span>
          </button>
        )
      })}
    </>
  )
}

export default function FileTree({ onClose }) {
  const { tree, activePath, count, loading, projectId, loadTree, openFile } = useFileTreeStore()
  const [collapsedDirs, setCollapsedDirs] = useState(() => new Set())

  const structure = useMemo(() => buildTree(tree.map((t) => t.path)), [tree])

  const toggleDir = (path) => {
    setCollapsedDirs((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  return (
    <div className="flex flex-col h-full bg-surface">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-border shrink-0">
        <span className="text-xs font-semibold text-content-muted flex items-center gap-1.5">
          文件
          <span className="text-content-subtle font-normal">({count})</span>
        </span>
        <div className="flex items-center gap-0.5">
          <button
            onClick={() => loadTree(projectId)}
            className="p-1 rounded text-content-subtle hover:text-primary hover:bg-surface-hover transition-colors"
            title="刷新文件树"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {onClose && (
            <button
              onClick={onClose}
              className="p-1 rounded text-content-subtle hover:text-content hover:bg-surface-hover transition-colors"
              title="收起文件树"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Tree body */}
      <div className="flex-1 overflow-y-auto py-1">
        {loading && tree.length === 0 ? (
          <div className="px-3 py-2 space-y-1.5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-4 rounded shimmer-bg" style={{ width: `${70 - i * 12}%` }} />
            ))}
          </div>
        ) : tree.length === 0 ? (
          <p className="px-3 py-4 text-xs text-content-subtle text-center">暂无文件</p>
        ) : (
          <TreeNodes
            node={structure}
            depth={0}
            collapsedDirs={collapsedDirs}
            toggleDir={toggleDir}
            activePath={activePath}
            onOpenFile={openFile}
          />
        )}
      </div>
    </div>
  )
}
