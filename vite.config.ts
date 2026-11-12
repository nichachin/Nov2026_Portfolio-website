import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  define: {
    // Netlify sets NETLIFY=true during its builds → use the Netlify Image CDN there.
    __IMAGE_CDN__: JSON.stringify(process.env.NETLIFY === 'true'),
  },
});
