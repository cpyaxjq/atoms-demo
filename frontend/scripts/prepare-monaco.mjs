// 构建前把 monaco-editor 的 min/vs 复制到 public/monaco/vs，
// 使前端从本地 /monaco/vs 加载 Monaco，避免从 CDN 加载导致国内编辑区黑屏。
import { existsSync, mkdirSync, cpSync, rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const src = resolve(root, 'node_modules/monaco-editor/min/vs')
const dest = resolve(root, 'public/monaco/vs')

if (!existsSync(src)) {
  console.warn('[prepare-monaco] node_modules/monaco-editor/min/vs 不存在，跳过（请先 npm install）。')
  process.exit(0)
}

mkdirSync(resolve(root, 'public/monaco'), { recursive: true })
if (existsSync(dest)) rmSync(dest, { recursive: true, force: true })
cpSync(src, dest, { recursive: true })
console.log('[prepare-monaco] 已复制 monaco vs 到 public/monaco/vs')
