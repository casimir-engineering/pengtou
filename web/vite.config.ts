import { build, defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { fileURLToPath } from 'node:url';

/** Bundles src/theme/head.ts into <head>, so the page is drawn in the right colours from the first frame. */
const themeScript = () => {
  let code: Promise<string> | null = null;
  return {
    name: 'inline-theme-script',
    async transformIndexHtml(html: string) {
      code ??= build({
        configFile: false,
        logLevel: 'silent',
        build: {
          write: false,
          target: ['es2020', 'safari15', 'chrome100'],
          minify: true,
          lib: { entry: fileURLToPath(new URL('./src/theme/head.ts', import.meta.url)), formats: ['iife'], name: 'szqSky' },
        },
      }).then((r: any) => (Array.isArray(r) ? r[0] : r).output[0].code as string);
      return html.replace('<!--theme-script-->', '<script>' + (await code).trim() + '</script>');
    },
  };
};

const backend = 'http://127.0.0.1:' + (process.env.PORT || '8787');

export default defineConfig({
  plugins: [themeScript(), preact()],
  build: {
    target: ['es2020', 'safari15', 'chrome100'],
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    fs: { allow: ['..'] },
    proxy: {
      '/api': { target: backend, changeOrigin: false },
      '/openapi.json': { target: backend },
      '^/q/[^/]+/(agent\\.md|mcp)': { target: backend },
    },
  },
});
