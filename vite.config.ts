import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { URL } from 'node:url'
import type { IncomingMessage, ServerResponse } from 'node:http'

// Development proxy is deliberately local-only. Desktop production build never runs it.
function localProxy(prefix: string, header: string, apiOnly: boolean): Plugin {
  return {
    name: prefix,
    configureServer(server) {
      server.middlewares.use(`/${prefix}`, (req: IncomingMessage, res: ServerResponse) => {
        const reject = (status: number, message: string) => { res.statusCode = status; res.end(message) }
        const host = req.headers.host ?? ''
        const origin = req.headers.origin
        const remote = req.socket.remoteAddress ?? ''
        if (!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(remote) || !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host) || (origin && origin !== `http://${host}` && origin !== `https://${host}`) || req.headers['sec-fetch-site'] === 'cross-site') return reject(403,'Local same-origin access only')
        if (!['GET','POST'].includes(req.method ?? '')) return reject(405,'Method not allowed')
        const raw = req.headers[header]
        if (typeof raw !== 'string') return reject(400,'Missing proxy origin')
        let target: URL
        try {
          const base = new URL(raw)
          // LLM Studio may use /v1 as its explicitly configured API prefix.
          if (!['http:','https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash || (apiOnly && base.pathname !== '/')) throw new Error('Invalid origin')
          const requestPath = req.url ?? '/'
          if (!requestPath.startsWith('/') || requestPath.startsWith('//') || requestPath.includes('\\')) throw new Error('Invalid path')
          target = new URL(base.pathname.replace(/\/$/,'') + requestPath, base.origin)
          if (target.origin !== base.origin || (apiOnly && !target.pathname.startsWith('/api/'))) throw new Error('Invalid destination')
        } catch { return reject(400,'Invalid proxy origin or path') }
        const transport = target.protocol === 'https:' ? httpsRequest : httpRequest
        const headers: Record<string,string> = {}
        for (const key of ['authorization','content-type','accept','content-length']) {
          const value = req.headers[key]; if (typeof value === 'string') headers[key]=value
        }
        const proxyReq = transport({hostname:target.hostname.replace(/^\[|\]$/g,''),port:target.port || undefined, path:target.pathname+target.search,method:req.method,headers,timeout:30000}, proxyRes => {
          if ((proxyRes.statusCode ?? 500) >= 300 && (proxyRes.statusCode ?? 500) < 400) { proxyRes.resume(); return reject(502,'Upstream redirect refused') }
          res.statusCode=proxyRes.statusCode ?? 502
          res.setHeader('content-type',proxyRes.headers['content-type'] ?? 'application/octet-stream')
          res.setHeader('cache-control','no-store')
          proxyRes.pipe(res)
        })
        proxyReq.on('timeout',()=>proxyReq.destroy(new Error('timeout')))
        proxyReq.on('error',()=>{if(!res.headersSent) reject(502,'Proxy request failed'); else res.destroy()})
        req.on('aborted',()=>proxyReq.destroy())
        req.pipe(proxyReq)
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), localProxy('ha-proxy','x-ha-base',true), localProxy('llmstudio-proxy','x-llm-base',false)],
  server: { host: '127.0.0.1' },
  resolve: {
    alias: {
      '@': path.resolve('src'),
    },
  },
  build: {
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom'],
          'vendor-xlsx': ['xlsx'],
          'vendor-ui': ['lucide-react', '@radix-ui/react-dialog', '@radix-ui/react-tabs', '@radix-ui/react-select', '@radix-ui/react-tooltip'],
        },
      },
    },
  },
})
