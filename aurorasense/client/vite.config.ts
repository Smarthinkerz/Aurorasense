import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': 'http://localhost:4000',
      '/socket.io': { target: 'http://localhost:4000', ws: true },
    },
  },
  build: {
    chunkSizeWarningLimit: 1600,
    rolldownOptions: {
      output: {
        // Keep the large libraries in their own chunks so a change to app code does not
        // make returning visitors download React, three.js or Tone.js again. three.js and
        // Tone.js are still reached only through the lazy routes (see bundle.test.ts and
        // vendorChunks.test.ts).
        codeSplitting: {
          groups: [
            // Shared runtime the first page already needs. Highest priority so the
            // three.js group below cannot absorb it and drag three.js into the entry.
            { name: 'vendor-react', priority: 3, test: /node_modules[\\/](react|react-dom|scheduler|zustand|react-router|cookie|set-cookie-parser)[\\/]/ },
            { name: 'vendor-three', priority: 2, test: /node_modules[\\/](three|@react-three|three-stdlib|camera-controls|maath|troika-[^\\/]+|meshline|stats-gl)[\\/]/ },
            { name: 'vendor-tone', priority: 1, test: /node_modules[\\/](tone|standardized-audio-context|automation-events)[\\/]/ },
          ],
        },
      },
    },
  },
});
