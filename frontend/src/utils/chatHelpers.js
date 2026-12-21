/**
 * 生成相关的共享工具函数。
 * 从 ChatArea 中提取的重复逻辑，减少代码冗余。
 */

// 后端 error 事件的 reason 码到友好提示的映射
const REASON_TIPS = {
  llm_not_configured: '（服务端尚未配置模型服务）',
  llm_empty_response: '（模型返回为空）',
  llm_ssl_error: '（与模型网关的加密连接异常）',
  llm_timeout: '（模型响应超时）',
  llm_auth_error: '（模型服务鉴权失败）',
  llm_http_error: '（模型服务返回异常）',
  internal_error: '（服务端内部错误）',
}

/**
 * 构造生成失败的错误消息。
 * @param {string} errMsg - 原始错误消息
 * @param {object} raw - 后端原始事件（可能含 reason 码）
 * @returns {string} 用户友好的错误消息
 */
export function buildErrorMessage(errMsg, raw) {
  const reason = (raw && raw.reason) || ''
  const baseMsg = (errMsg && String(errMsg).trim()) || '生成服务暂时不可用'
  const reasonTip = REASON_TIPS[reason] || ''
  const detail = baseMsg + reasonTip
  return `生成失败：${detail}。别担心，你当前的代码已为你保留。可以点「重新生成」再试，或换个描述。`
}

/**
 * 构造生成成功的摘要文本。
 * @param {boolean} isBuiltin - 是否来自内置模板
 * @param {string} finalText - LLM 返回的文本
 * @param {string} prompt - 用户原始提示词
 * @param {function} isValidHtml - HTML 校验函数
 * @returns {string} 摘要文本
 */
export function buildSuccessSummary(isBuiltin, finalText, prompt, isValidHtml) {
  if (isBuiltin) {
    return 'LLM 暂时不可用，已为你返回离线内置应用。\n\n✅ 页面已生成，可在编辑区查看和修改，在预览区查看运行效果。'
  }
  if (finalText && !isValidHtml(finalText)) {
    return finalText + '\n\n✅ 代码已生成，可在编辑区和预览区查看。'
  }
  return `✅ 已根据「${prompt}」生成页面，可在右侧编辑区查看和修改，在预览区查看运行效果。`
}
