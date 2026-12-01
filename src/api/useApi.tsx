import { useCallback, useEffect, useState } from 'react';
import { ApiError } from './client';
// 상태 컴포넌트는 교수·학생 화면이 함께 쓰는 공용 UI예요. 컨텍스트 기본값이 'ko'라서
// Provider가 없는 학생 화면에서는 지금처럼 한국어로 나옵니다.
import { useProfessorLanguage } from '../components/workspace/professor/ProfessorLanguageContext';
export type ApiState<T> = { data: T | null; loading: boolean; error: Error | null; retry: () => void };
/** Small request-state hook; request functions remain owned by src/api modules. */
export function useApi<T>(request: () => Promise<T>, dependencies: readonly unknown[] = []): ApiState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(null);
    request().then((result) => { if (active) setData(result); }).catch((reason: unknown) => {
      const detail = reason instanceof Error ? reason : new Error('요청을 불러오지 못했어요.');
      console.error('[API request failed]', detail);
      if (active) setError(detail);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...dependencies, attempt]);
  return { data, loading, error, retry };
}
export function ApiLoadingState({ label }: { label?: string }) {
  const { language } = useProfessorLanguage();
  return <div className="api-state api-state--loading" role="status" aria-live="polite">{label ?? (language === 'en' ? 'Loading…' : '불러오는 중…')}</div>;
}
/**
 * 서버가 준 message는 사용자에게 보여줄 문구(화면 언어에 맞춰 내려옴)라서 그대로 씁니다.
 * 네트워크·전송 오류(code 0)는 "Failed to fetch" 같은 내부 문구라서 일반 안내로 바꿉니다.
 */
export function ApiErrorState({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const { language } = useProfessorLanguage();
  const serverMessage = error instanceof ApiError && error.code > 0 ? error.message.trim() : '';
  const fallback = language === 'en' ? 'We couldn’t load this. Please try again in a moment.' : '불러오지 못했어요. 잠시 후 다시 시도해 주세요.';
  return <div className="api-state api-state--error" role="alert"><span>{serverMessage || fallback}</span><button type="button" className="btn-ghost" onClick={onRetry}>{language === 'en' ? 'Try again' : '다시 시도'}</button></div>;
}
export function ApiEmptyState({ message }: { message: string }) { return <div className="api-state api-state--empty" role="status">{message}</div>; }
