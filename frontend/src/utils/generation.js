import { isValidHtml } from '../api/client'

/**
 * 后端「通用兜底页」特征文本。
 * 来源：backend/app/services/builtin_templates.py 的 default_page()。
 * 说明：后端修复后，无内置模板匹配时应走 LLM 主路径真实生成；
 * 只有在 LLM 真正失败时才会以 error 事件暴露。前端优先用后端显式标记
 * （raw.degraded / raw.source === 'fallback_default'）判断，文本嗅探仅作兜底。
 */
export const DEGRADED_MARKERS = [
  '未匹配到内置模板',
  '已生成通用页面',
  '配置 LLM API 后可生成任意应用',
]

// 编辑器初始占位骨架，视为「空」，不作为真实页面渲染，避免一句话占位符。
const DEFAULT_SKELETON_MARKERS = ['Hello, Atoms Demo!']

/** 是否为后端通用兜底页（对小白无意义、不应作为成功结果展示） */
export function isDegradedPage(content) {
  if (!content || typeof content !== 'string') return false
  return DEGRADED_MARKERS.some((m) => content.includes(m))
}

/** 是否为编辑器初始占位骨架 */
export function isDefaultSkeleton(content) {
  if (!content || typeof content !== 'string') return false
  return DEFAULT_SKELETON_MARKERS.some((m) => content.includes(m))
}

/**
 * 是否为「真实可预览内容」：非空、合法 HTML、非骨架、非兜底页。
 * 正常生成的真实页面一律返回 true —— 前端绝不能把正常页面误判为降级而隐藏。
 */
export function isRealContent(content) {
  if (!content || typeof content !== 'string' || !content.trim()) return false
  if (isDegradedPage(content)) return false
  if (isDefaultSkeleton(content)) return false
  return isValidHtml(content)
}
