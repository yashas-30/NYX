import liveUiEditorBabelPlugin from './live-ui-editor.babel-plugin.js';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import wasm from 'vite-plugin-wasm';
import topLevelAwait from 'vite-plugin-top-level-await';
import { VitePWA } from 'vite-plugin-pwa';
import svgr from 'vite-plugin-svgr';
import { visualizer } from 'rollup-plugin-visualizer';

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, '.', '');
  const repoName = process.env.GITHUB_REPOSITORY
    ? process.env.GITHUB_REPOSITORY.split('/')[1]
    : 'NYX';
  const isGitHubPages = process.env.GITHUB_PAGES === 'true';
  const base =
    command === 'serve'
      ? '/'
      : process.env.VITE_BASE_PATH ||
        process.env.VITE_BASE_URL ||
        (isGitHubPages ? `/${repoName}/` : './');

  return {
    base,
    plugins: [
      // NOTE: Mock backend removed — all /api/* calls now route through Tauri IPC (invoke()).
      (react as any)(
        command === 'serve' ? { babel: { plugins: [liveUiEditorBabelPlugin] } } : undefined
      ),
      tailwindcss(),
      wasm(),
      topLevelAwait(),
      svgr(),
      ...(mode === 'production'
        ? [
            VitePWA({
              registerType: 'autoUpdate',
              workbox: {
                maximumFileSizeToCacheInBytes: 40 * 1024 * 1024,
              },
              manifest: {
                name: 'NYX Coder Workspace',
                short_name: 'NYX',
                description: 'Transparent agentic AI coding workspace',
                theme_color: '#09090b',
                icons: [
                  {
                    src: '/icon-192.png',
                    sizes: '192x192',
                    type: 'image/png',
                  },
                  {
                    src: '/icon-512.png',
                    sizes: '512x512',
                    type: 'image/png',
                  },
                ],
              },
            }),
            visualizer({
              open: false,
              gzipSize: true,
              brotliSize: true,
              filename: 'dist/stats.html',
            }),
          ]
        : []),
    ],
    define: {
      'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY),
    },
    optimizeDeps: {
      exclude: ['tiktoken'],
      include: [
        'react',
        'react-dom',
        'lucide-react',
        'zustand',
        'zustand/middleware',
        'framer-motion',
        '@base-ui/react',
        'sonner',
        'clsx',
        'tailwind-merge',
        'react-markdown',
        'remark-gfm',
        '@tanstack/react-virtual',
        'async-mutex',
      ],
    },

    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
        '@src': path.resolve(__dirname, './src'),
        '@server': path.resolve(__dirname, './server'),
        '@shared': path.resolve(__dirname, './src/shared'),
        '@features': path.resolve(__dirname, './src/features'),
        '@core': path.resolve(__dirname, './src/core'),
        '@assets': path.resolve(__dirname, './src/assets'),
      },
    },
    build: {
      target: 'esnext',
      chunkSizeWarningLimit: 8000,
      rollupOptions: {
        external: ['tiktoken'],
        onwarn(warning, warn) {
          if (warning.code === 'MODULE_LEVEL_DIRECTIVE') return;
          if (warning.message.includes('is dynamically imported by')) return;
          warn(warning);
        },
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('shiki')) return 'vendor-shiki';
              if (id.includes('katex') || id.includes('rehype-katex') || id.includes('remark-math'))
                return 'vendor-katex';
              if (id.includes('react-markdown') || id.includes('remark') || id.includes('rehype'))
                return 'vendor-markdown';
              if (id.includes('@tanstack/react-virtual')) return 'vendor-virtual';
              if (id.includes('lucide-react')) return 'vendor-icons';
              if (id.includes('motion')) return 'vendor-animation';
              if (id.includes('recharts') || id.includes('d3')) return 'vendor-charts';
              if (id.includes('@base-ui')) return 'vendor-base-ui';
            }
          },
        },
      },
    },
    clearScreen: false,
    server: {
      host: '0.0.0.0',
      port: 3000,
      strictPort: true,
      watch: {
        usePolling: false,
        ignored: [
          '**/src-tauri/**',
          '**/.nyx-state/**',
          '**/.nyx-cache/**',
          '**/.nyx-models/**',
          '**/.nyx-logs/**',
          '**/.nyx-keys/**',
          '**/.nyx-backups/**',
          '**/nyx.db*',
          '**/scratch/**',
          '**/server.log',
          '**/server.err',
          '**/config.json',
          '**/conversations.json',
        ],
      },
      proxy: undefined /* process.env.FASTIFY_VITE_EMBEDDED ? undefined : {
        '/uploads': {
          target: 'http://127.0.0.1:3001',
          changeOrigin: true,
          secure: false,
        },
        '/api': {
          target: 'http://127.0.0.1:3001',
          changeOrigin: true,
          secure: false,
          configure: (proxy, options) => {
            proxy.on('error', (err: any, req, res: any) => {
              if (err.code === 'ECONNREFUSED') {
                if (!res.headersSent) {
                  res.writeHead(503, { 'Content-Type': 'application/json' });
                }
                res.end(JSON.stringify({ error: 'Server starting, please retry...' }));
              }
            });
          }
        },
        '/ws': {
          target: 'http://127.0.0.1:3001',
          changeOrigin: true,
          ws: true,
          secure: false,
          configure: (proxy, options) => {
            proxy.on('error', (err: any, req, res: any) => {
              if (err.code === 'ECONNREFUSED') {
                if (res.writeHead && !res.headersSent) {
                  res.writeHead(503, { 'Content-Type': 'application/json' });
                }
                if (res.end) res.end(JSON.stringify({ error: 'Server starting, please retry...' }));
              }
            });
          }
        },
      } */,
    },
  };
});
