import { create } from 'zustand'
import { projectApi, guessLanguageFromPath } from '../api/client'
import { useEditorStore } from './editorStore'

/**
 * 文件树状态（独立于 editorStore，绝不覆盖运行预览所需的单文件 HTML）。
 *
 * 后端契约（见 outputs/file-tree-api.md）：
 * - 运行预览 / 分享永远用整份 html_content（单文件 HTML），iframe srcDoc 下相对路径会 404；
 * - 目录树只是「虚拟视图」：GET /files 拿元数据，GET /files/content?path= 按需取内容。
 *
 * 因此本 store 只负责「目录树 + 文件内容只读视图」，不写入 editorStore，
 * 避免把 editorStore 里用于运行预览的完整单文件 index.html 覆盖成拆分后的相对路径版本。
 */
export const useFileTreeStore = create((set, get) => ({
  tree: [],           // [{ path, language, size }]
  activePath: 'index.html',
  count: 0,
  loading: false,
  error: null,
  contents: {},       // path -> content（只读缓存）
  projectId: null,

  setActivePath: (activePath) => set({ activePath }),

  /**
   * 加载项目文件树。projectId 为空 / 后端不可用 / 空列表时兜底单 index.html。
   * 成功：拉元数据 + 预取默认文件（index.html）内容；其它文件点开时按需取。
   */
  loadTree: async (projectId) => {
    set({ loading: true, error: null, projectId: projectId || null })
    try {
      if (!projectId) throw new Error('no-project')
      const list = await projectApi.listFiles(projectId)
      if (!list || list.length === 0) throw new Error('empty')

      const tree = list.map((f) => ({
        path: f.path,
        language: f.language || guessLanguageFromPath(f.path),
        size: typeof f.size === 'number' ? f.size : null,
      }))
      const activePath = tree.find((t) => /(^|\/)index\.html$/i.test(t.path))?.path || tree[0].path

      // 预取默认文件内容（失败不阻断）
      const contents = {}
      try {
        const c = await projectApi.getFileContent(projectId, activePath)
        contents[activePath] = c.content ?? ''
      } catch {
        /* ignore */
      }

      set({ tree, activePath, count: tree.length, loading: false, error: null, contents })
    } catch (e) {
      // 兜底单文件：优先展示 editorStore 现有 index.html 内容（只读，不影响运行预览）
      const editor = useEditorStore.getState()
      const files = editor.getAllFiles ? editor.getAllFiles() : []
      const html = files.find((f) => (f.name || '').toLowerCase().endsWith('.html')) || files[0]
      const path = html?.name || 'index.html'
      const contents = html ? { [path]: html.content || '' } : {}
      set({
        tree: [{ path, language: guessLanguageFromPath(path), size: (html?.content || '').length || null }],
        activePath: path,
        count: 1,
        loading: false,
        error: null,
        contents,
      })
    }
  },

  /**
   * 打开某个文件：选中并（按需）拉取其内容用于只读展示。
   */
  openFile: async (path) => {
    if (!path) return
    set({ activePath: path })
    const { projectId, contents } = get()
    if (contents[path] !== undefined) return
    if (!projectId) return
    try {
      const c = await projectApi.getFileContent(projectId, path)
      set((s) => ({ contents: { ...s.contents, [path]: c.content ?? '' } }))
    } catch {
      set((s) => ({ contents: { ...s.contents, [path]: '' } }))
    }
  },

  reset: () =>
    set({ tree: [], activePath: 'index.html', count: 0, loading: false, error: null, contents: {}, projectId: null }),

  /**
   * 更新某个文件的内容（用户手动编辑时调用）。
   * 同时同步到 editorStore，确保预览区实时更新。
   */
  setContent: (path, content) => {
    set((s) => ({ contents: { ...s.contents, [path]: content } }))
  },
}))
