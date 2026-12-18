import React, { useState, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Settings, X, Save, Cpu, Key, Link2, RotateCcw, Check, AlertCircle } from 'lucide-react'

const API_BASE = '/api'

export default function SettingsModal({ open, onClose }) {
  const [settings, setSettings] = useState(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState(null)
  const [showKey, setShowKey] = useState(false)

  // Form state
  const [form, setForm] = useState({
    api_base_url: '',
    api_key: '',
    model: '',
    extra_models: '',
    max_tokens: 32768,
  })

  const fetchSettings = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`${API_BASE}/settings`)
      if (!res.ok) throw new Error(`Failed: ${res.status}`)
      const data = await res.json()
      setSettings(data)
      setForm({
        api_base_url: data.api_base_url || '',
        api_key: '',
        model: data.model || '',
        extra_models: data.extra_models || '',
        max_tokens: data.max_tokens || 32768,
      })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (open && !settings) {
      fetchSettings()
    }
  }, [open, settings, fetchSettings])

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    setSaved(false)
    try {
      const body = {}
      if (form.api_base_url && form.api_base_url !== settings.api_base_url) {
        body.api_base_url = form.api_base_url
      }
      if (form.api_key) {
        body.api_key = form.api_key
      }
      if (form.model && form.model !== settings.model) {
        body.model = form.model
      }
      if (form.extra_models !== settings.extra_models) {
        body.extra_models = form.extra_models
      }
      if (form.max_tokens !== settings.max_tokens) {
        body.max_tokens = form.max_tokens
      }

      const res = await fetch(`${API_BASE}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error(`Failed: ${res.status}`)
      const data = await res.json()
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
      // Refresh settings
      await fetchSettings()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleReset = () => {
    if (settings) {
      setForm({
        api_base_url: settings.api_base_url || '',
        api_key: '',
        model: settings.model || '',
        extra_models: settings.extra_models || '',
        max_tokens: settings.max_tokens || 32768,
      })
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50"
            onClick={onClose}
          />
          {/* Modal */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            transition={{ duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
            className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-lg mx-4 bg-surface rounded-2xl border border-border shadow-float z-50 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-surface-hover">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary to-accent flex items-center justify-center">
                  <Settings className="w-4.5 h-4.5 text-white" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-content">模型设置</h3>
                  <p className="text-xs text-content-subtle">配置自定义大模型 API</p>
                </div>
              </div>
              <button onClick={onClose} className="p-2 rounded-lg text-content-muted hover:bg-surface-active hover:text-content transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content */}
            <div className="p-6 space-y-5 max-h-[70vh] overflow-y-auto">
              {loading ? (
                <div className="flex items-center justify-center py-12">
                  <div className="loading-dots"><span></span><span></span><span></span></div>
                </div>
              ) : error ? (
                <div className="p-4 bg-red-500/10 rounded-xl border border-red-500/20">
                  <div className="flex items-center gap-2 text-red-500 text-sm">
                    <AlertCircle className="w-4 h-4" />
                    {error}
                  </div>
                </div>
              ) : (
                <>
                  {/* Status badge */}
                  {settings && (
                    <div className="flex items-center gap-2">
                      {settings.llm_enabled ? (
                        <span className="badge badge-success">
                          <span className="w-1.5 h-1.5 rounded-full bg-green-500" />
                          LLM 已连接
                        </span>
                      ) : (
                        <span className="badge badge-error">
                          <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                          LLM 未配置
                        </span>
                      )}
                      <span className="text-xs text-content-subtle">
                        当前: {settings.all_models?.join(', ')}
                      </span>
                    </div>
                  )}

                  {/* API Base URL */}
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-content-muted">
                      <Link2 className="w-3.5 h-3.5" />API 地址
                      {settings?.api_base_url_configured && (
                        <span className="badge badge-info ml-auto">已配置（已隐藏）</span>
                      )}
                    </label>
                    <input
                      value={form.api_base_url}
                      onChange={(e) => setForm({ ...form, api_base_url: e.target.value })}
                      placeholder={settings?.api_base_url_configured ? '已配置（已隐藏），留空则不修改' : 'https://api.openai.com/v1'}
                      className="w-full px-3.5 py-2.5 bg-surface-hover border border-border rounded-xl text-sm text-content placeholder:text-content-subtle focus:outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/20 transition-all font-mono"
                    />
                    <p className="text-[11px] text-content-subtle">OpenAI 兼容格式的 API 端点，需包含 /v1</p>
                  </div>

                  {/* API Key */}
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-content-muted">
                      <Key className="w-3.5 h-3.5" />API Key
                      {settings?.api_key_configured && (
                        <span className="badge badge-info ml-auto">已配置（已隐藏）</span>
                      )}
                    </label>
                    <div className="relative">
                      <input
                        type={showKey ? 'text' : 'password'}
                        value={form.api_key}
                        onChange={(e) => setForm({ ...form, api_key: e.target.value })}
                        placeholder={settings?.api_key_configured ? '••••••••（留空则不修改）' : 'sk-...'}
                        className="w-full px-3.5 py-2.5 pr-20 bg-surface-hover border border-border rounded-xl text-sm text-content placeholder:text-content-subtle focus:outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/20 transition-all font-mono"
                      />
                      <button
                        onClick={() => setShowKey(!showKey)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-content-subtle hover:text-primary transition-colors"
                      >
                        {showKey ? '隐藏' : '显示'}
                      </button>
                    </div>
                  </div>

                  {/* Model Name */}
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-content-muted">
                      <Cpu className="w-3.5 h-3.5" />默认模型
                    </label>
                    <input
                      value={form.model}
                      onChange={(e) => setForm({ ...form, model: e.target.value })}
                      placeholder="glm-5.4"
                      className="w-full px-3.5 py-2.5 bg-surface-hover border border-border rounded-xl text-sm text-content placeholder:text-content-subtle focus:outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/20 transition-all font-mono"
                    />
                  </div>

                  {/* Extra Models */}
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-content-muted">
                      <Cpu className="w-3.5 h-3.5" />额外模型
                    </label>
                    <input
                      value={form.extra_models}
                      onChange={(e) => setForm({ ...form, extra_models: e.target.value })}
                      placeholder="glm-5.3-flash,deepseek-flash"
                      className="w-full px-3.5 py-2.5 bg-surface-hover border border-border rounded-xl text-sm text-content placeholder:text-content-subtle focus:outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/20 transition-all font-mono"
                    />
                    <p className="text-[11px] text-content-subtle">逗号分隔的额外模型名称</p>
                  </div>

                  {/* Max Tokens */}
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-content-muted">
                      <Settings className="w-3.5 h-3.5" />Max Tokens
                    </label>
                    <div className="flex items-center gap-3">
                      <input
                        type="range"
                        min="4096"
                        max="65536"
                        step="4096"
                        value={form.max_tokens}
                        onChange={(e) => setForm({ ...form, max_tokens: parseInt(e.target.value) })}
                        className="flex-1 accent-primary"
                      />
                      <span className="text-sm font-mono text-content w-16 text-right">{form.max_tokens}</span>
                    </div>
                    <p className="text-[11px] text-content-subtle">推荐 32768+（模型 reasoning 也计入此预算）</p>
                  </div>
                </>
              )}
            </div>

            {/* Footer */}
            {!loading && !error && (
              <div className="flex items-center gap-3 px-6 py-4 border-t border-border bg-surface-hover">
                <button
                  onClick={handleReset}
                  disabled={saving}
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-medium text-content-muted hover:text-content hover:bg-surface-active transition-all disabled:opacity-50"
                >
                  <RotateCcw className="w-4 h-4" />重置
                </button>
                <div className="flex-1" />
                <button
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl text-sm font-medium text-content-muted hover:text-content hover:bg-surface-active transition-all"
                >
                  取消
                </button>
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-primary to-accent text-white text-sm font-medium hover:opacity-90 transition-all disabled:opacity-50 shadow-glow"
                >
                  {saving ? (
                    <><div className="loading-dots"><span></span><span></span><span></span></div></>
                  ) : saved ? (
                    <><Check className="w-4 h-4" />已保存</>
                  ) : (
                    <><Save className="w-4 h-4" />保存</>
                  )}
                </button>
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
