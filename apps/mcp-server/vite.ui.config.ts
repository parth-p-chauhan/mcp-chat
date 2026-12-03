import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// The MCP App view is a browser bundle, but it is built by the MCP server
// package: the server owns the HTML it hands to hosts via `resources/read`.
// `viteSingleFile` inlines everything so the resource is one self-contained
// document (important for the sandbox CSP: no extra network requests).
export default defineConfig({
  root: resolve(import.meta.dirname, 'ui'),
  build: {
    outDir: resolve(import.meta.dirname, 'dist/ui'),
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      input: resolve(import.meta.dirname, 'ui/list.html'),
    },
  },
  plugins: [viteSingleFile()],
})
