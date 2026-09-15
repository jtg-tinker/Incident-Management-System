import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, type Plugin } from 'vite'

// Inlines the built JS/CSS into dist/index.html so it can be opened directly
// from the filesystem (file://) without a web server.
function inlineAssets(): Plugin {
  return {
    name: 'inline-assets',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const html = bundle['index.html']
      if (!html || html.type !== 'asset') return
      let source = String(html.source)
      for (const [fileName, chunk] of Object.entries(bundle)) {
        if (fileName === 'index.html') continue
        const code = chunk.type === 'chunk' ? chunk.code : String(chunk.source)
        const scriptTag = new RegExp(`<script[^>]*src="\\.?/?${fileName}"[^>]*></script>`)
        const linkTag = new RegExp(`<link[^>]*href="\\.?/?${fileName}"[^>]*>`)
        if (fileName.endsWith('.js') && scriptTag.test(source)) {
          // Move the script to the end of <body> so #root exists when it runs.
          source = source
            .replace(scriptTag, '')
            .replace('</body>', () => `<script>${code}</script>\n  </body>`)
          delete bundle[fileName]
        } else if (fileName.endsWith('.css') && linkTag.test(source)) {
          source = source.replace(linkTag, () => `<style>${code}</style>`)
          delete bundle[fileName]
        }
      }
      html.source = source
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), inlineAssets()],
  build: { modulePreload: false },
  server: { proxy: { '/api': `http://localhost:${process.env.PORT ?? 3001}` } },
})
