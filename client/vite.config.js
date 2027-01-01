import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ command, mode, isPreview }) => {
  if (command === 'build' && process.env.VERCEL === '1') {
    const env = loadEnv(mode, process.cwd(), 'VITE_')
    const api = URL.parse(env.VITE_API_URL || '')
    if (!api || api.protocol !== 'https:' || api.pathname.replace(/\/$/, '') !== '/api' ||
        api.username || api.password || api.search || api.hash || ['localhost', '127.0.0.1', '[::1]'].includes(api.hostname)) {
      throw new Error('Set VITE_API_URL to the deployed HTTPS backend URL ending in /api before building on Vercel.')
    }
  }

  return {
    // Keep Ctrl+K available for Ask IntentFlow during local development.
    devtools: process.env.INTENTFLOW_DEVTOOLS === 'true' ? { apply: 'serve' } : false,
    plugins: [react(), tailwindcss()],
    ...(isPreview ? { preview: { proxy: { '/api': 'http://127.0.0.1:5000' } } } : {}),
    test: {
      environment: 'jsdom',
      setupFiles: './src/test/setup.js',
    },
  }
})
