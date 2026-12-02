// @ts-check
import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';
import { loadEnv } from 'vite';

const env = loadEnv(process.env.NODE_ENV || 'production', process.cwd(), '');

const siteUrl =
  process.env.PUBLIC_SITE_URL ||
  env.PUBLIC_SITE_URL ||
  'https://r0d404.github.io';

const rawBasePath =
  process.env.PUBLIC_BASE_PATH ||
  env.PUBLIC_BASE_PATH ||
  '/';

const basePath = rawBasePath.startsWith('/') ? rawBasePath : `/${rawBasePath}`;

// https://astro.build/config
export default defineConfig({
  output: 'server',
  adapter: vercel(),
  site: siteUrl,
  base: basePath,
  vite: {
    ssr: {
      noExternal: true,
    },
  },
});
