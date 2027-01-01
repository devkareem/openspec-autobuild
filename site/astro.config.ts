import { satteri } from '@astrojs/markdown-satteri';
import { defineConfig, passthroughImageService } from 'astro/config';
import { join } from 'node:path';
import { documents } from './src/markdown.ts';
import { REPOSITORY } from './src/repository.ts';

export default defineConfig({
  // GitHub Pages puts the name of the repository into the address. With an address of our own, this is "/".
  base: '/openspec-autobuild/',
  trailingSlash: 'always',
  // "localhost" has two addresses, and another program can answer at the other one.
  server: { host: '127.0.0.1' },
  markdown: {
    // The documents stay as they were written: no other quotes, and code without colors of its own.
    processor: satteri({ hastPlugins: [documents], features: { smartPunctuation: false } }),
    syntaxHighlight: false,
  },
  image: { service: passthroughImageService() },
  devToolbar: { enabled: false },
  // Not in node_modules, where several builds at the same time take each other's files away.
  cacheDir: './.astro/cache',
  vite: {
    cacheDir: './.astro/vite',
    plugins: [
      {
        // The documents are outside of this folder, and otherwise a change in them is not noticed.
        name: 'watch-the-documents',
        configureServer: ({ watcher }) => void watcher.add(join(REPOSITORY, 'docs')),
      },
    ],
  },
});
