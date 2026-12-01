/**
 * "목업(예시) 데이터로 보여주는 중" 안내.
 * - page: 화면 제목 위 안내 바. reason이 'fallback'(실서버 연결 실패로 목 데이터를 보여 주는 중)이면 "다시 연결" 버튼을 보여 줍니다.
 * - inline: 팝업 안 한 줄 안내.
 */
type Props = {
  variant: 'page' | 'inline';
  /** 'mock': VITE_USE_MOCK 목 모드 · 'fallback': 실서버 연결 실패로 목 데이터를 대신 보여 주는 중 */
  reason?: 'mock' | 'fallback';
  onRetry?: () => void;
  /** 화면 언어에 맞춘 번역 함수(없으면 한국어) */
  t?: (text: string) => string;
};

export function MockDataNotice({ variant, reason = 'mock', onRetry, t = (text) => text }: Props) {
  if (variant === 'inline') return <p className="mock-notice mock-notice--inline" role="note">{t('ⓘ 목업 데이터로 보는 중 · 서버 연결이 안 돼서 수정 내용은 이 화면에서만 바뀌어요.')}</p>;
  return <div className="mock-notice mock-notice--page" role="status">
    <p><b>{t(reason === 'fallback' ? 'ⓘ 서버에 연결되지 않아 지금은 목업(예시) 데이터로 보여주고 있어요.' : 'ⓘ 지금은 목업(예시) 데이터로 보여주고 있어요.')}</b> <span>{t('저장·게시는 실제 서버에 반영되지 않아요. 연결되면 자동으로 실제 데이터로 바뀌어요.')}</span></p>
    {reason === 'fallback' && onRetry && <button type="button" className="mock-notice__retry" onClick={onRetry}>{t('다시 연결')}</button>}
  </div>;
}
