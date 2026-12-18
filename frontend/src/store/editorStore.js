import { create } from 'zustand'

export const useEditorStore = create((set, get) => ({
  files: {
    'index.html': {
      name: 'index.html',
      language: 'html',
      content: '<!DOCTYPE html>\n<html>\n<head>\n  <title>Preview</title>\n</head>\n<body>\n  <div id="app">Hello, Atoms Demo!</div>\n</body>\n</html>',
    },
  },
  activeFile: 'index.html',
  editorReady: false,

  setActiveFile: (activeFile) => set({ activeFile }),
  setEditorReady: (editorReady) => set({ editorReady }),

  setFileContent: (filename, content) => {
    set((state) => ({
      files: {
        ...state.files,
        [filename]: {
          ...state.files[filename],
          content,
        },
      },
    }))
  },

  setFiles: (files) => {
    const fileMap = {}
    files.forEach((f) => {
      fileMap[f.name] = f
    })
    set({ files: fileMap, activeFile: files[0]?.name || 'index.html' })
  },

  addFile: (file) => {
    set((state) => ({
      files: { ...state.files, [file.name]: file },
    }))
  },

  removeFile: (filename) => {
    set((state) => {
      const newFiles = { ...state.files }
      delete newFiles[filename]
      const activeFile =
        state.activeFile === filename
          ? Object.keys(newFiles)[0] || 'index.html'
          : state.activeFile
      return { files: newFiles, activeFile }
    })
  },

  getAllFiles: () => {
    const { files } = get()
    return Object.values(files)
  },
}))
