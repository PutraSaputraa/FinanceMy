import process from 'node:process'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import goldBuyback from './netlify/functions/gold-buyback.mjs'

function goldBuybackDev(apiKey) {
  return {
    name: 'financemy-gold-buyback-dev',
    configureServer(server) {
      server.middlewares.use('/.netlify/functions/gold-buyback', async (request, response) => {
        const result = await goldBuyback({ method: request.method }, { apiKey })
        response.writeHead(result.status, Object.fromEntries(result.headers))
        response.end(await result.text())
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), goldBuybackDev(loadEnv(mode, process.cwd(), 'UBS_').UBS_ZAPI_API_KEY)],
}))
