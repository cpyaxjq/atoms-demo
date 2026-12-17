# React + Vite + TailwindCSS 前端实战：构建 AI 代码生成交互界面

> 本文是「Atoms-Demo 全栈实战」系列第三篇。从项目初始化到组件设计，从 SSE 流式渲染到 Monaco Editor 代码编辑，完整拆解 Atoms-Demo 前端的实现细节。

## 一、技术栈与项目初始化

### 1.1 依赖清单

```json
{
  "dependencies": {
    "react": "^18.2.0",
    "zustand": "^4.5.0",
    "framer-motion": "^11.0.0",
    "lucide-react": "^0.344.0",
    "@monaco-editor/react": "^4.6.0",
    "react-markdown": "^9.0.1",
    "remark-gfm": "^4.0.0",
    "nanoid": "^5.0.0"
  },
  "devDependencies": {
    "vite": "^5.1.0",
    "tailwindcss": "^3.4.1",
    "@vitejs/plugin-react": "^4.2.1"
  }
}
```

| 库 | 用途 | 选型理由 |
|---|------|---------|
| Zustand | 状态管理 | 比 Redux 轻量 90%，API 直观，无 boilerplate |
| Framer Motion | 动画 | React 生态最佳动画库，声明式 API |
| Monaco Editor | 代码编辑 | VS Code 同款，支持语法高亮+智能提示 |
| React Markdown | Markdown 渲染 | 渲染 AI 返回的 Markdown 内容 |

### 1.2 Vite 配置

```js
// vite.config.js
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { '/api': 'http://localhost:8000' },
  },
})
```

---

## 二、应用架构与布局设计

### 2.1 三栏式布局

Atoms-Demo 前端灵感来自 VS Code 的工作区设计：

```
┌──────┬──────────────────────────────────────┐
│      │  对话区    │  代码编辑器  │  预览面板  │
│ 侧   │  ChatArea  │  CodeEditor │  Preview  │
│ 边   │            │             │           │
│ 栏   │            │             │           │
└──────┴──────────────────────────────────────┘
```

### 2.2 App 组件结构

```jsx
function App() {
  const [activeView, setActiveView] = useState('chat')
  const [layoutMode, setLayoutMode] = useState('split')
  const { initTheme } = useThemeStore()

  useEffect(() => { initTheme() }, [initTheme])

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-surface">
      <Sidebar activeView={activeView} setActiveView={setActiveView} />
      <main className="flex-1 overflow-hidden">
        <AnimatePresence mode="wait">
          {activeView === 'chat' && <ChatView layoutMode={layoutMode} />}
          {activeView === 'projects' && <ProjectPanel />}
          {activeView === 'templates' && <TemplateGallery />}
        </AnimatePresence>
      </main>
    </div>
  )
}
```

### 2.3 布局权重系统

```jsx
const LAYOUT_MODES = {
  'split':         { chat: 1, editor: 1, preview: 1 },
  'chat-only':     { chat: 1, editor: 0, preview: 0 },
  'editor-preview':{ chat: 0, editor: 1, preview: 1 },
  'preview-only':  { chat: 0, editor: 0, preview: 1 },
}

// 动态计算 flex 百分比
const totalWeight = layout.chat + layout.editor + layout.preview
const chatFlex = (layout.chat / totalWeight) * 100
```

权重系统比硬编码百分比更灵活——新增布局模式只需添加一行配置。

---

## 三、聊天交互区（ChatArea）

### 3.1 消息气泡设计

```jsx
function MessageBubble({ message }) {
  const isUser = message.role === 'user'
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={`flex gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
    >
      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
        isUser ? 'bg-surface-active' : 'bg-gradient-to-br from-primary to-accent'
      }`}>
        {isUser ? '🧑' : <Sparkles className="w-4 h-4 text-white" />}
      </div>
      <div className={`rounded-xl px-4 py-3 ${
        isUser ? 'bg-primary text-white' : 'bg-surface-hover'
      }`}>
        {isUser ? (
          <p className="text-sm whitespace-pre-wrap">{message.content}</p>
        ) : (
          <ReactMarkdown remarkPlugins={[remarkGfm]}>
            {message.content}
          </ReactMarkdown>
        )}
      </div>
    </motion.div>
  )
}
```

用户消息靠右蓝色背景，AI 消息靠左灰色背景并使用 ReactMarkdown 渲染。Framer Motion 入场动画（opacity + y 位移）。

### 3.2 流式消息实时展示

```jsx
function StreamingMessage({ content }) {
  return (
    <motion.div className="flex gap-3">
      <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary to-accent">
        <Sparkles className="w-4 h-4 text-white" />
      </div>
      <div className="rounded-xl px-4 py-3 bg-surface-hover">
        <p className="text-sm text-content-muted mb-2">正在生成代码...</p>
        {content && (
          <pre className="text-xs bg-surface-active rounded-lg p-3 max-h-32 overflow-hidden">
            {content.slice(-200)}
          </pre>
        )}
        <div className="loading-dots"><span></span><span></span><span></span></div>
      </div>
    </motion.div>
  )
}
```

**关键策略：** 只显示最新 200 字符，避免长代码导致 DOM 渲染卡顿。三个跳动点提供视觉反馈。

### 3.3 输入交互

Enter 发送 / Shift+Enter 换行，textarea 自动调整高度，流式生成时发送按钮变为停止按钮：

```jsx
const handleKeyDown = (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    handleSend()
  }
}

// 自动高度
useEffect(() => {
  if (textareaRef.current) {
    textareaRef.current.style.height = 'auto'
    textareaRef.current.style.height = Math.min(
      textareaRef.current.scrollHeight, 200
    ) + 'px'
  }
}, [input])
```

---

## 四、SSE 流式通信实现

### 4.1 前端 SSE 客户端

使用 `fetch` + `ReadableStream` 接收 SSE（EventSource 不支持 POST）：

```js
export const chatApi = {
  stream: async (prompt, options = {}) => {
    const { onChunk, onComplete, onError, signal } = options

    const res = await fetch(`${API_BASE}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, stream: true }),
      signal,
    })

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let codeContent = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const data = line.slice(6)
          if (data === '[DONE]') {
            onComplete?.({ code: codeContent })
            return
          }
          const parsed = JSON.parse(data)
          if (parsed.type === 'chunk') {
            codeContent += parsed.content
            onChunk?.(parsed.content)
          } else if (parsed.type === 'done') {
            onComplete?.({ code: parsed.content || codeContent })
            return
          }
        }
      }
    }
  },
}
```

### 4.2 错误降级

当 LLM API 不可用时，前端使用本地 fallback 代码生成，确保体验不中断：

```js
onError: () => {
  const fallbackCode = generateFallbackCode(prompt)
  useChatStore.getState().updateMessage(assistantMsgId, {
    content: '代码已准备就绪！',
    generatedCode: fallbackCode,
  })
  setFiles([{ name: 'index.html', content: fallbackCode }])
}
```

---

## 五、代码预览面板（PreviewArea）

### 5.1 iframe 沙箱预览

```jsx
export default function PreviewArea() {
  const [device, setDevice] = useState('desktop')
  const { getAllFiles } = useEditorStore()

  const buildPreviewHTML = useCallback(() => {
    const allFiles = getAllFiles()
    const htmlFile = allFiles.find(f => f.name.endsWith('.html')) || allFiles[0]
    let content = htmlFile?.content || ''

    // 注入 CSS 和 JS 文件
    const cssFiles = allFiles.filter(f => f.name.endsWith('.css'))
    if (cssFiles.length > 0 && content.includes('</head>')) {
      const cssTags = cssFiles.map(f => `<style>\n${f.content}\n</style>`).join()
      content = content.replace('</head>', `${cssTags}\n</head>`)
    }

    return content
  }, [getAllFiles])

  return (
    <iframe
      srcDoc={previewContent}
      sandbox="allow-scripts allow-forms allow-modals allow-popups allow-same-origin"
      className="w-full h-full border-0"
    />
  )
}
```

### 5.2 多设备预览

```jsx
const DEVICES = [
  { id: 'desktop', label: '桌面', icon: Monitor, width: '100%', height: '100%' },
  { id: 'tablet', label: '平板', icon: Tablet, width: '768px', height: '1024px' },
  { id: 'mobile', label: '手机', icon: Smartphone, width: '375px', height: '667px' },
]
```

支持三种设备尺寸预览，通过容器宽高实现响应式模拟。sandbox 属性限制权限：允许脚本和表单，禁止 top-navigation 防止重定向父页面。

---

## 六、状态管理（Zustand）

### 6.1 Chat Store

```js
export const useChatStore = create((set, get) => ({
  messages: [],
  isStreaming: false,
  streamContent: '',
  currentProjectId: null,

  addMessage: (message) => {
    const msg = { id: nanoid(), role: 'user', content: '', ...message }
    set(state => ({ messages: [...state.messages, msg] }))
    return msg.id
  },

  appendStreamContent: (chunk) =>
    set(state => ({ streamContent: state.streamContent + chunk })),

  getLatestCode: () => {
    const messages = get().messages
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'assistant' && messages[i].generatedCode) {
        return messages[i].generatedCode
      }
    }
    return null
  },
}))
```

### 6.2 Zustand vs Redux

| 对比项 | Redux | Zustand |
|--------|-------|---------|
| 代码量 | ~100 行 boilerplate | ~20 行 |
| 学习成本 | 高 | 低（set/get） |
| 包体积 | 2.6KB | 1.1KB |
| 异步 | 需 redux-thunk | 原生支持 |

---

## 七、动画与交互细节

### 7.1 视图切换

```jsx
<AnimatePresence mode="wait">
  {activeView === 'chat' && (
    <motion.div key="chat"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }}
      exit={{ opacity: 0 }} transition={{ duration: 0.15 }}
    >
      <ChatView />
    </motion.div>
  )}
</AnimatePresence>
```

`mode="wait"` 确保旧视图退出后新视图才入场，避免叠加闪烁。

### 7.2 快捷命令

欢迎页展示快捷命令卡片，一键发送预设 prompt：

```jsx
const QUICK_COMMANDS = [
  { icon: '📝', label: '待办清单', prompt: '创建一个带本地存储的待办清单应用' },
  { icon: '🎨', label: '个人主页', prompt: '设计一个现代风格个人主页' },
  { icon: '📊', label: '数据看板', prompt: '创建一个数据可视化看板' },
]
```

---

## 八、总结

### 技术亮点

1. **SSE 流式全链路**：fetch + ReadableStream 实现，支持中断和降级
2. **多布局切换**：权重系统驱动 4 种布局模式无缝切换
3. **iframe 沙箱预览**：多设备模拟 + 安全隔离
4. **Zustand 轻量状态管理**：20 行代码替代 Redux 100 行
5. **Framer Motion 动画**：视图切换 + 消息入场 + 加载动画

### 文件结构

```
frontend/src/
├── App.jsx              # 主应用
├── api/client.js        # API 客户端 (SSE)
├── components/
│   ├── ChatArea.jsx     # 聊天交互区
│   ├── CodeEditor.jsx   # Monaco 代码编辑器
│   ├── PreviewArea.jsx  # iframe 预览面板
│   ├── ProjectPanel.jsx # 项目管理
│   └── TemplateGallery.jsx
├── store/
│   ├── chatStore.js     # 对话状态
│   ├── editorStore.js   # 编辑器状态
│   ├── projectStore.js  # 项目状态
│   └── themeStore.js    # 主题状态
└── utils/fallbackCode.js
```

---

> **系列导航**
>
> - [blog-01: 项目概述与架构设计](./blog-01-架构设计.md)
> - [blog-02: ECS 服务器环境搭建实战](./blog-02-ECS环境搭建实战.md)
> - [blog-03: 前端开发实战](./blog-03-前端开发实战.md) ← 当前
> - blog-04: 后端开发实战（敬请期待）
