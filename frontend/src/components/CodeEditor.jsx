import React, { useState, useRef } from 'react'
import Editor from '@monaco-editor/react'
import { FileCode2, X, Copy, Check, FilePlus } from 'lucide-react'
import { useEditorStore } from '../store/editorStore'
import { useThemeStore } from '../store/themeStore'

export default function CodeEditor() {
  const { theme } = useThemeStore()
  const { files, activeFile, setActiveFile, setFileContent, addFile, removeFile } = useEditorStore()
  const [copied, setCopied] = useState(false)
  const [showNewFile, setShowNewFile] = useState(false)
  const [newFileName, setNewFileName] = useState('')
  const fileNames = Object.keys(files)
  const currentFile = files[activeFile]

  const handleEditorChange = (value) => {
    setFileContent(activeFile, value || '')
  }

  const handleCopy = () => {
    if (currentFile) {
      navigator.clipboard.writeText(currentFile.content)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const getLanguage = (filename) => {
    const ext = filename.split('.').pop()
    const map = { js: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript', html: 'html', css: 'css', json: 'json', md: 'markdown', py: 'python' }
    return map[ext] || 'plaintext'
  }

  const handleAddFile = () => {
    const name = newFileName.trim()
    if (name && !files[name]) {
      addFile({ name, language: getLanguage(name), content: '' })
      setActiveFile(name)
    }
    setNewFileName('')
    setShowNewFile(false)
  }

  return (
    <div className="flex flex-col h-full bg-surface">
      {/* File tabs */}
      <div className="flex items-center border-b border-border bg-surface-hover overflow-x-auto shrink-0">
        <div className="flex items-center">
          {fileNames.map((name) => (
            <div key={name}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm cursor-pointer border-r border-border transition-colors group ${
                activeFile === name ? 'bg-surface text-primary font-medium' : 'text-content-muted hover:bg-surface-active'}`}>
              <FileCode2 className="w-3.5 h-3.5" />
              <span onClick={() => setActiveFile(name)}>{name}</span>
              {fileNames.length > 1 && (
                <button onClick={() => removeFile(name)}
                  className="opacity-0 group-hover:opacity-100 transition-opacity hover:text-red-500">
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
        </div>
        <button onClick={() => setShowNewFile(true)}
          className="px-3 py-2.5 text-content-muted hover:text-content hover:bg-surface-active transition-colors">
          <FilePlus className="w-4 h-4" />
        </button>
        {showNewFile && (
          <div className="flex items-center gap-1 px-2">
            <input autoFocus value={newFileName} onChange={(e) => setNewFileName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleAddFile(); if (e.key === 'Escape') setShowNewFile(false) }}
              placeholder="filename.html" onBlur={() => setShowNewFile(false)}
              className="w-32 px-2 py-1 text-xs bg-surface border border-border rounded focus:outline-none focus:border-primary" />
          </div>
        )}
        <div className="flex-1" />
        <button onClick={handleCopy}
          className="flex items-center gap-1.5 px-3 py-2.5 text-xs text-content-muted hover:text-content transition-colors">
          {copied ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? '已复制' : '复制'}
        </button>
      </div>

      {/* Editor */}
      <div className="flex-1 overflow-hidden">
        {currentFile ? (
          <Editor
            height="100%"
            language={getLanguage(activeFile)}
            value={currentFile.content}
            onChange={handleEditorChange}
            theme={theme === 'dark' ? 'vs-dark' : 'light'}
            loading={<div className="flex items-center justify-center h-full text-content-muted">加载编辑器...</div>}
            options={{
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
              <p className="text-sm">选择一个文件开始编辑</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
