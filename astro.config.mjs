import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://tools.techcapitallab.com',
  output: 'static',
  trailingSlash: 'always',
  build: {
    format: 'directory',
  },
  vite: {
    build: {
      target: 'es2020',
    },
  },
});
