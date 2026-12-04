import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base: './' にしておくと GitHub Pages のサブパスでも Netlify でもそのまま動く
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    // three.js（3D キャラクター）は地図を開いたときに別ファイルで読み込むので、その大きさ（約 630kB）までは警告しない
    chunkSizeWarningLimit: 700,
  },
})
