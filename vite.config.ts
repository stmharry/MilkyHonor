import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
export default defineConfig({
  base: './',
  define: { __VERSION__: JSON.stringify(version) },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 850,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'engine', test: /node_modules[\\/]three[\\/]build[\\/]/ },
            // Keep static illustrations, recipes and build tables cacheable
            // across updates to the simulation, netcode or room controls.
            { name: 'catalog', test: /src[\\/](?:ui[\\/]icons(?:[\\/]|\.ts)|sim[\\/]items[\\/](?:catalog|presets)\.ts)/ },
          ],
        },
      },
    },
  },
})
