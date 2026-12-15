import { defineConfig } from 'vite';

export default defineConfig({
  // The bundle is served from a static subpath as well as the dev server, so
  // asset URLs stay relative and a plain `npm run build` matches deployment.
  base: './',
});
