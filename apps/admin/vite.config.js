import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  base: './',
  server: {
    proxy: {
      '/auth': 'https://xinxu-artflow.com',
      '/admin': 'https://xinxu-artflow.com',
      '/departments': 'https://xinxu-artflow.com',
    },
  },
});
