import { create } from 'zustand'
import { projectApi } from '../api/client'

export const useProjectStore = create((set, get) => ({
  projects: [],
  currentProject: null,
  loading: false,
  error: null,
  searchQuery: '',

  setSearchQuery: (searchQuery) => set({ searchQuery }),

  fetchProjects: async () => {
    set({ loading: true, error: null })
    try {
      const projects = await projectApi.list()
      set({ projects: projects || [], loading: false })
    } catch (err) {
      // Fallback to localStorage if API not available
      const local = JSON.parse(localStorage.getItem('atoms-projects') || '[]')
      set({ projects: local, loading: false, error: null })
    }
  },

  createProject: async (project) => {
    set({ loading: true, error: null })
    try {
      const created = await projectApi.create(project)
      set((state) => ({
        projects: [created, ...state.projects],
        currentProject: created,
        loading: false,
      }))
      // Also save to localStorage as backup
      const local = JSON.parse(localStorage.getItem('atoms-projects') || '[]')
      local.unshift(created)
      localStorage.setItem('atoms-projects', JSON.stringify(local))
      return created
    } catch (err) {
      // Fallback: create locally
      const localProject = {
        id: Date.now().toString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        ...project,
      }
      set((state) => ({
        projects: [localProject, ...state.projects],
        currentProject: localProject,
        loading: false,
      }))
      const local = JSON.parse(localStorage.getItem('atoms-projects') || '[]')
      local.unshift(localProject)
      localStorage.setItem('atoms-projects', JSON.stringify(local))
      return localProject
    }
  },

  updateProject: async (id, updates) => {
    try {
      const updated = await projectApi.update(id, updates)
      set((state) => ({
        projects: state.projects.map((p) =>
          p.id === id ? { ...p, ...updates, updatedAt: new Date().toISOString() } : p
        ),
        currentProject:
          state.currentProject?.id === id
            ? { ...state.currentProject, ...updates }
            : state.currentProject,
      }))
      // Update localStorage
      const local = JSON.parse(localStorage.getItem('atoms-projects') || '[]')
      const idx = local.findIndex((p) => p.id === id)
      if (idx >= 0) {
        local[idx] = { ...local[idx], ...updates, updatedAt: new Date().toISOString() }
        localStorage.setItem('atoms-projects', JSON.stringify(local))
      }
      return updated
    } catch (err) {
      set((state) => ({
        projects: state.projects.map((p) =>
          p.id === id ? { ...p, ...updates, updatedAt: new Date().toISOString() } : p
        ),
      }))
    }
  },

  deleteProject: async (id) => {
    try {
      await projectApi.delete(id)
    } catch (err) {
      // Ignore API error, still remove locally
    }
    set((state) => ({
      projects: state.projects.filter((p) => p.id !== id),
      currentProject:
        state.currentProject?.id === id ? null : state.currentProject,
    }))
    // Update localStorage
    const local = JSON.parse(localStorage.getItem('atoms-projects') || '[]')
    const filtered = local.filter((p) => p.id !== id)
    localStorage.setItem('atoms-projects', JSON.stringify(filtered))
  },

  setCurrentProject: (project) => set({ currentProject: project }),

  getFilteredProjects: () => {
    const { projects, searchQuery } = get()
    if (!searchQuery) return projects
    const q = searchQuery.toLowerCase()
    return projects.filter(
      (p) =>
        p.name?.toLowerCase().includes(q) ||
        p.description?.toLowerCase().includes(q) ||
        p.prompt?.toLowerCase().includes(q)
    )
  },
}))
