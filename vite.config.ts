import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base: './' にしておくと GitHub Pages のサブパスでも Netlify でもそのまま動く
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    // 地図（MapLibre、約 1.1MB）と three.js（3D キャラクター、約 630kB）は
    // 地図を開いたときに別ファイルで読み込むので、その大きさまでは警告しない
    chunkSizeWarningLimit: 1200,
  },
})
