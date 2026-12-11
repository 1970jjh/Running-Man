import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(() => {
    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
      },
      plugins: [react()],
      // 주의: API 키를 define 으로 주입하지 마세요. 값이 브라우저 번들에 그대로 노출됩니다.
      // Gemini 키는 서버 함수(api/gemini.js)의 환경변수 GEMINI_API_KEY 로만 사용합니다.
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
