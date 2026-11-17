import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

declare const process: { env: Record<string, string | undefined> };

// 后端默认 8081（本机 8080 被其他项目占用）；可用 SKY_CHAT_API 环境变量覆盖
const apiTarget = process.env.SKY_CHAT_API || 'http://localhost:8081';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: true,
      },
    },
  },
});
