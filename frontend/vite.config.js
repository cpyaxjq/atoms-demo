import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      workbox: {
        // 预缓存静态资源
        globPatterns: ['**/*.{js,css,svg,woff,woff2}'],
        // 排除大文件和动态资源
        globIgnores: ['**/monaco/**'],
        // 运行时缓存：API 请求使用 NetworkFirst 策略
        runtimeCaching: [
          {
            urlPattern: /^https?:\/\/[^/]+\/api\//,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'api-cache',
              expiration: {
                maxEntries: 50,
                maxAgeSeconds: 60 * 60, // 1 小时
              },
            },
          },
        ],
      },
      manifest: {
        name: 'Atoms Demo - AI代码生成平台',
        short_name: 'Atoms Demo',
        description: 'AI Agent 驱动的代码生成平台',
        theme_color: '#818cf8',
        background_color: '#12121c',
        display: 'standalone',
        icons: [
          {
            src: '/favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        ws: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 1500,
    // 启用 CSS 代码分割
    cssCodeSplit: true,
    // 使用 esbuild 压缩（比 terser 更快）
    minify: 'esbuild',
    rollupOptions: {
      output: {
        // 细粒度 manualChunks 策略：将重型依赖独立打包，减小首屏 JS 体积
        manualChunks: {
          'monaco-editor': ['@monaco-editor/react'],
          'vendor': ['react', 'react-dom', 'react-router-dom'],
          'markdown': ['react-markdown', 'remark-gfm', 'react-syntax-highlighter'],
          'motion': ['framer-motion'],
          'icons': ['lucide-react'],
        },
      },
    },
  },
  esbuild: {
    // 生产环境移除 debugger 和 console.log（保留 console.error 和 console.warn）
    drop: ['debugger'],
    pure: ['console.log'],
  },
})
