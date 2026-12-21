import React, { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Sparkles, ArrowRight, Search } from 'lucide-react'
import { TEMPLATES, TEMPLATE_CATEGORIES } from '../constants/templates'

function TemplateCard({ template, onUse }) {
  return (
    <motion.div layout initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }}
      className="group relative bg-surface-hover rounded-2xl border border-border hover:border-border-hover overflow-hidden transition-all">
      {/* Color header */}
      <div className={`h-32 bg-gradient-to-br ${template.color} relative overflow-hidden`}>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-5xl opacity-80 group-hover:scale-110 transition-transform duration-300">{template.icon}</span>
        </div>
        <div className="absolute top-3 right-3 px-2 py-1 rounded-full bg-black/20 backdrop-blur-sm text-white text-xs font-medium">
          {template.category}
        </div>
      </div>

      {/* Content */}
      <div className="p-5">
        <h3 className="text-base font-semibold text-content mb-1">{template.name}</h3>
        <p className="text-sm text-content-muted line-clamp-2 mb-4">{template.description}</p>
        <div className="flex flex-wrap gap-1.5 mb-4">
          {template.tags.map((tag) => (
            <span key={tag} className="px-2 py-0.5 rounded-md bg-surface-active text-xs text-content-subtle">
              {tag}
            </span>
          ))}
        </div>
        <button onClick={() => onUse(template)}
          className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-gradient-to-r from-primary to-accent text-white text-sm font-medium hover:opacity-90 transition-opacity group">
          <Sparkles className="w-4 h-4" />
          一键使用
          <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
        </button>
      </div>
    </motion.div>
  )
}

export default function TemplateGallery({ onUseTemplate }) {
  const [category, setCategory] = useState('全部')
  const [search, setSearch] = useState('')

  const filteredTemplates = TEMPLATES.filter((t) => {
    const matchCategory = category === '全部' || t.category === category
    const matchSearch = !search ||
      t.name.toLowerCase().includes(search.toLowerCase()) ||
      t.description.toLowerCase().includes(search.toLowerCase()) ||
      t.tags.some((tag) => tag.toLowerCase().includes(search.toLowerCase()))
    return matchCategory && matchSearch
  })

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="p-6 border-b border-border shrink-0">
        <h1 className="text-xl font-bold text-content mb-1">🎨 模板画廊</h1>
        <p className="text-sm text-content-muted mb-4">选择一个模板快速开始构建</p>

        {/* Search */}
        <div className="relative mb-4">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-content-subtle" />
          <input value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索模板..." className="w-full pl-10 pr-4 py-2.5 bg-surface-hover border border-border rounded-lg text-sm text-content placeholder:text-content-subtle focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all" />
        </div>

        {/* Categories */}
        <div className="flex flex-wrap gap-2">
          {TEMPLATE_CATEGORIES.map((cat) => (
            <button key={cat} onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all focus-ring ${
                category === cat
                  ? 'bg-primary text-white'
                  : 'bg-surface-hover text-content-muted hover:bg-surface-active hover:text-content border border-border'}`}>
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Templates grid */}
      <div className="flex-1 overflow-y-auto p-6">
        {filteredTemplates.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-content-muted">
            <Search className="w-16 h-16 mb-4 opacity-20" />
            <p className="text-sm">未找到匹配的模板</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            <AnimatePresence>
              {filteredTemplates.map((template) => (
                <TemplateCard key={template.id} template={template} onUse={onUseTemplate} />
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  )
}
