import React, { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Search, Trash2, FolderOpen, Clock, Plus, Code2, Eye, X } from 'lucide-react'
import { useProjectStore } from '../store/projectStore'
import { useEditorStore } from '../store/editorStore'
import { useChatStore } from '../store/chatStore'
import { Share2, History } from 'lucide-react'

function ProjectCard({ project, onOpen, onDelete, onShare, onHistory }) {
  const date = new Date(project.createdAt).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })
  const hasCode = !!(project.generatedCode || project.generated_code || project.htmlContent)
  const codeLength = (project.generatedCode || project.generated_code || project.htmlContent || '').length
  return (
    <motion.div layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}
      className="group relative bg-surface-hover rounded-xl border border-border hover:border-border-hover p-4 transition-all cursor-pointer"
      onClick={() => onOpen(project)}>
      <div className="flex items-start justify-between mb-3">
        <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-primary/20 to-accent/20 flex items-center justify-center">
          <Code2 className="w-5 h-5 text-primary" />
        </div>
        <div className="flex items-center gap-1">
          {hasCode && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-green-500/10 text-green-500 font-medium">
              {codeLength > 1000 ? `${Math.round(codeLength / 1024 * 10) / 10}KB` : `${codeLength}B`}
            </span>
          )}
          <button onClick={(e) => { e.stopPropagation(); onDelete(project.id) }}
            className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-content-subtle hover:text-red-500 hover:bg-red-500/10 transition-all">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
      <h3 className="text-sm font-semibold text-content mb-1 truncate">{project.name}</h3>
      <p className="text-xs text-content-muted line-clamp-2 mb-3">{project.description || project.prompt || '无描述'}</p>
      <div className="flex items-center gap-3 text-xs text-content-subtle">
        <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{date}</span>
        {hasCode && <span className="flex items-center gap-1"><Code2 className="w-3 h-3" />已生成</span>}
      </div>
      {/* Quick actions */}
      <div className="flex items-center gap-1 mt-2 opacity-0 group-hover:opacity-100 transition-opacity">
        {onShare && (
          <button onClick={(e) => { e.stopPropagation(); onShare(project) }}
            className="flex items-center gap-1 px-2 py-1 rounded text-xs text-content-subtle hover:text-primary hover:bg-surface-active transition-all">
            <Share2 className="w-3 h-3" /> 分享
          </button>
        )}
        {onHistory && (
          <button onClick={(e) => { e.stopPropagation(); onHistory(project) }}
            className="flex items-center gap-1 px-2 py-1 rounded text-xs text-content-subtle hover:text-primary hover:bg-surface-active transition-all">
            <History className="w-3 h-3" /> 历史
          </button>
        )}
      </div>
    </motion.div>
  )
}

export default function ProjectPanel({ onOpenProject }) {
  const { projects, loading, searchQuery, setSearchQuery, fetchProjects, deleteProject, getFilteredProjects, setCurrentProject } = useProjectStore()
  const { setFiles } = useEditorStore()
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(null)

  useEffect(() => { fetchProjects() }, [fetchProjects])

  const filteredProjects = getFilteredProjects()

  const handleOpen = (project) => {
    setCurrentProject(project)
    if (project.files?.length > 0) {
      setFiles(project.files)
    } else if (project.generatedCode) {
      setFiles([{ name: 'index.html', language: 'html', content: project.generatedCode }])
    }
    if (onOpenProject) onOpenProject(project)
  }

  const handleDelete = (id) => {
    deleteProject(id)
    setShowDeleteConfirm(null)
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="p-6 border-b border-border shrink-0">
        <h1 className="text-xl font-bold text-content mb-1">📁 项目管理</h1>
        <p className="text-sm text-content-muted mb-4">管理你的AI生成项目</p>
        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-content-subtle" />
          <input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜索项目..." className="w-full pl-10 pr-4 py-2.5 bg-surface-hover border border-border rounded-lg text-sm text-content placeholder:text-content-subtle focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all" />
        </div>
      </div>

      {/* Project list */}
      <div className="flex-1 overflow-y-auto p-6">
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <div className="loading-dots"><span></span><span></span><span></span></div>
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-content-muted">
            <FolderOpen className="w-16 h-16 mb-4 opacity-20" />
            <p className="text-sm font-medium mb-1">{searchQuery ? '未找到匹配的项目' : '还没有项目'}</p>
            <p className="text-xs text-content-subtle">{searchQuery ? '试试其他关键词' : '在AI对话区生成你的第一个项目'}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <AnimatePresence>
              {filteredProjects.map((project) => (
                <ProjectCard key={project.id} project={project} onOpen={handleOpen}
                  onDelete={(id) => setShowDeleteConfirm(id)}
                  onShare={null}
                  onHistory={null}
                />
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* Delete confirmation */}
      <AnimatePresence>
        {showDeleteConfirm && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-sm z-10"
            onClick={() => setShowDeleteConfirm(null)}>
            <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} exit={{ scale: 0.9 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-surface rounded-xl border border-border p-6 max-w-sm w-full mx-4 shadow-xl">
              <h3 className="text-lg font-semibold text-content mb-2">确认删除？</h3>
              <p className="text-sm text-content-muted mb-4">此操作不可撤销，项目将被永久删除。</p>
              <div className="flex gap-3">
                <button onClick={() => setShowDeleteConfirm(null)}
                  className="flex-1 py-2.5 rounded-lg bg-surface-hover text-content-muted hover:bg-surface-active transition-colors text-sm font-medium">
                  取消
                </button>
                <button onClick={() => handleDelete(showDeleteConfirm)}
                  className="flex-1 py-2.5 rounded-lg bg-red-500 text-white hover:bg-red-600 transition-colors text-sm font-medium">
                  删除
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
