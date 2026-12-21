import React from 'react'

/**
 * 全局错误边界：捕获子组件渲染异常，展示友好错误页而非白屏。
 * 支持「重试」按钮恢复错误状态。
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null, errorInfo: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    this.setState({ errorInfo })
    // 输出到控制台便于调试
    console.error('ErrorBoundary caught:', error, errorInfo)
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null, errorInfo: null })
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center h-screen w-screen bg-surface text-content p-8">
          <div className="w-16 h-16 rounded-2xl bg-red-500/10 flex items-center justify-center mb-4">
            <svg className="w-8 h-8 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h1 className="text-lg font-semibold text-content mb-2">页面出现了一些问题</h1>
          <p className="text-sm text-content-muted mb-1 max-w-md text-center">
            应用遇到了一个意外错误。你可以尝试重新加载页面，或点击下方按钮重试。
          </p>
          {this.state.error?.message && (
            <p className="text-xs text-content-subtle mb-4 max-w-md font-mono break-all">
              {this.state.error.message}
            </p>
          )}
          <div className="flex items-center gap-3">
            <button
              onClick={this.handleRetry}
              className="px-4 py-2.5 rounded-lg bg-gradient-to-r from-primary to-accent text-white text-sm font-medium hover:opacity-90 transition-opacity"
            >
              重试
            </button>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 rounded-lg bg-surface-hover text-content-muted hover:bg-surface-active text-sm font-medium transition-colors"
            >
              刷新页面
            </button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
