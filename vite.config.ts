import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // 로그인 유지(refresh 쿠키)용: /auth/* 요청만 프론트와 같은 주소로 보냈다가 백엔드로 중계합니다.
  // 백엔드 쿠키가 SameSite=Lax라서 주소가 다른 곳(localhost → sslip.io)으로 직접 보내면 브라우저가 쿠키를 저장하지 않아요.
  // `VITE_AUTH_SAME_ORIGIN=true`일 때 src/api/client.ts가 /auth/* 를 상대 경로로 호출합니다.
  const authProxy = env.VITE_API_BASE_URL
    ? { '/auth': { target: env.VITE_API_BASE_URL.replace(/\/$/, ''), changeOrigin: true, secure: true } }
    : undefined;
  return {
    plugins: [react()],
    server: {
      host: '0.0.0.0',
      port: 3000,
      strictPort: true,
      proxy: authProxy,
    },
    preview: {
      host: '0.0.0.0',
      port: 3000,
      strictPort: true,
      proxy: authProxy,
    },
    build: {
      target: 'es2022',
      assetsInlineLimit: 2048,
    },
  };
});
