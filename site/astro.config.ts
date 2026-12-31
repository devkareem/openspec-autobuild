import { satteri } from '@astrojs/markdown-satteri';
import { defineConfig, passthroughImageService } from 'astro/config';
import { documents } from './src/markdown.ts';

export default defineConfig({
  // GitHub Pages puts the name of the repository into the address. Then this is "/<repository>/".
  base: '/',
  trailingSlash: 'always',
  markdown: {
    // The documents stay as they were written: no other quotes, and code without colors of its own.
    processor: satteri({ hastPlugins: [documents], features: { smartPunctuation: false } }),
    syntaxHighlight: false,
  },
  image: { service: passthroughImageService() },
  devToolbar: { enabled: false },
});
