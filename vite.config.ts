import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const KATEX_FONTS_DIR = path.resolve(__dirname, 'node_modules/katex/dist/fonts');
const FONT_MIME_TYPES: Record<string, string> = {
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

function katexDevFontsPlugin(): Plugin {
  return {
    name: 'katex-dev-fonts',
    apply: 'serve',
    enforce: 'pre',
    configureServer(server) {
      server.middlewares.use('/katex-fonts', (req, res, next) => {
        const rawPath = (req.url ?? '').split('?')[0];
        const fileName = path.basename(rawPath);
        if (!fileName || fileName !== rawPath.replace(/^\//, '')) {
          return next();
        }
        const filePath = path.join(KATEX_FONTS_DIR, fileName);
        if (!filePath.startsWith(KATEX_FONTS_DIR) || !fs.existsSync(filePath)) {
          return next();
        }
        const ext = path.extname(fileName).toLowerCase();
        const mime = FONT_MIME_TYPES[ext] ?? 'application/octet-stream';
        res.statusCode = 200;
        res.setHeader('Content-Type', mime);
        res.setHeader('Cache-Control', 'public, max-age=3600');
        fs.createReadStream(filePath).pipe(res);
      });
    },
    transform(code, id) {
      const cleanId = id.split('?')[0];
      if (cleanId.endsWith('katex.min.css') || cleanId.endsWith('katex.css')) {
        return {
          code: code.replace(/url\((['"]?)(?:\/node_modules\/katex\/dist\/)?fonts\//g, 'url($1/katex-fonts/'),
          map: null,
        };
      }
      return null;
    },
  };
}

export default defineConfig(({ command }) => ({
  base: command === 'build' ? './' : '/',
  plugins: [katexDevFontsPlugin(), react(), tailwindcss()],
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsInlineLimit: 4096,
  },
  server: {
    fs: {
      strict: false,
      allow: ['.'],
    },
    watch: {
      ignored: ['**/harmonyos/**', '**/dist/**', '**/*.tsbuildinfo', '**/.agents/**', '**/.claude/**'],
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: true,
    include: ['src/**/*.test.{ts,tsx}'],
  },
})) as never;
