import { useEffect } from 'react';
import { ApiError } from '../../../api/client';
import { ApiErrorState, ApiLoadingState } from '../../../api/useApi';

/** 연습을 여는 중 문구. 복습 문제는 처음 열 때 AI 출제로 수십 초 걸릴 수 있어요. */
export function PracticeLoading({ subjectLabel, review }: { subjectLabel: string; review: boolean }) {
  return <ApiLoadingState label={review ? 'AI가 복습 문제를 만들고 있어요… 처음 열 때는 수십 초 걸릴 수 있어요.' : `${subjectLabel} 연습을 불러오는 중…`} />;
}

const RETRY_IN_PROGRESS_MS = 5000;

/**
 * 연습(특히 주차 복습 문제)을 열지 못했을 때.
 * - 409 REVIEW_NOT_READY: 서버 message 그대로(주차 문제 미제출·강의자료 없음)
 * - 409 REVIEW_IN_PROGRESS: 출제 중 안내 후 잠시 뒤 자동으로 다시 불러옴
 * - 503 AI_UNAVAILABLE: 다시 시도(다시 부르면 새로 출제)
 * - 그 밖의 오류: 기존 오류 표시
 */
export function PracticeOpenError({ error, onRetry, onBack }: { error: Error; onRetry: () => void; onBack: () => void }) {
  const code = error instanceof ApiError ? error.errorCode : '';
  useEffect(() => {
    if (code !== 'REVIEW_IN_PROGRESS') return;
    const timer = window.setTimeout(onRetry, RETRY_IN_PROGRESS_MS);
    return () => window.clearTimeout(timer);
  }, [code, onRetry]);
  if (code === 'REVIEW_IN_PROGRESS') return <ApiLoadingState label="AI가 복습 문제를 만드는 중이에요. 잠시 후 자동으로 다시 불러올게요." />;
  if (code === 'REVIEW_NOT_READY' || (code === 'NOT_FOUND' && error.message)) return <div className="api-state api-state--error" role="alert"><span>{error.message}</span><button type="button" className="btn-ghost" onClick={onBack}>돌아가기</button></div>;
  if (code === 'AI_UNAVAILABLE') return <div className="api-state api-state--error" role="alert"><span>복습 문제를 만들지 못했어요. 다시 시도하면 새로 만들어요.</span><button type="button" className="btn-ghost" onClick={onRetry}>다시 시도</button></div>;
  return <ApiErrorState error={error} onRetry={onRetry} />;
}
