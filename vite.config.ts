import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { renderBooks } from './web/render.ts';

const file = resolve(process.env.SHIORI_FILE || 'books.csv');

// the books go into the html at build time, the page loads no data
function books(): Plugin {
  return {
    name: 'shiori-books',
    configureServer(server) {
      server.watcher.add(file);
      server.watcher.on('change', (path) => {
        if (path === file) server.ws.send({ type: 'full-reload' });
      });
    },
    transformIndexHtml(html) {
      if (!existsSync(file)) {
        throw new Error(`${file} not found, set SHIORI_FILE to your books.csv`);
      }
      return renderBooks(
        html,
        readFileSync(file, 'utf8'),
        new Date().getFullYear(),
      );
    },
  };
}

export default defineConfig({
  root: 'web',
  base: './',
  build: { outDir: '../dist', emptyOutDir: true },
  plugins: [books()],
});
