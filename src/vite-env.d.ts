/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_USE_MOCK?: string;
  /** 'true'이면 /auth/* 요청을 프론트와 같은 주소로 보냅니다(개발 서버·Vercel이 백엔드로 중계). 로그인 유지 쿠키용. */
  readonly VITE_AUTH_SAME_ORIGIN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
