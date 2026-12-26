import { create } from 'zustand'

/**
 * 全局生成状态：让「对话区」与「预览区」共享同一次生成的进度/结果，
 * 保证任何阶段预览区都能给出明确反馈（进度 / 流式预览 / 友好错误 / 降级提示），
 * 绝不出现「空白」或「一句占位符」。
 *
 * status:
 *   idle       空闲
 *   connecting 已提交，等待首包
 *   streaming  正在接收代码（partial 为已收到的增量 HTML，可做流式预览）
 *   success    成功拿到有效代码（source: llm | builtin）
 *   degraded   拿到的是通用兜底占位页（后端承诺不再出现，仅防御性处理）
 *   error      生成失败（SSE error / 网络错误 / 空结果）
 */
export const useGenerationStore = create((set) => ({
  status: 'idle',
  message: '',
  prompt: '',
  source: '',   // llm | builtin
  reason: '',   // error 场景的机器码
  partial: '',  // 生成中的增量 HTML（流式预览用）
  // 验证状态：idle | verifying | passed | failed | skipped
  verificationStatus: 'idle',
  verificationResult: null, // { success, total_scenarios, passed, failed, duration_ms, scenarios }
  verificationProgress: [], // [{ scenario, passed, message }]
  setStatus: (status, opts = {}) =>
    set((s) => ({
      status,
      message: opts.message !== undefined ? opts.message : s.message,
      prompt: opts.prompt !== undefined ? opts.prompt : s.prompt,
      source: opts.source !== undefined ? opts.source : s.source,
      reason: opts.reason !== undefined ? opts.reason : s.reason,
      partial: opts.partial !== undefined ? opts.partial : s.partial,
    })),
  setVerification: (vStatus, result = null) =>
    set((s) => ({
      verificationStatus: vStatus,
      verificationResult: result !== null ? result : s.verificationResult,
    })),
  addVerificationProgress: (item) =>
    set((s) => ({
      verificationProgress: [...s.verificationProgress, item],
    })),
  reset: () => set({
    status: 'idle', message: '', source: '', reason: '', partial: '',
    verificationStatus: 'idle', verificationResult: null, verificationProgress: [],
  }),
}))
