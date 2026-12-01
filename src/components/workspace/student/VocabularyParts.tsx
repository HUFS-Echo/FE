import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { ApiError, USE_MOCK } from '../../../api/client';
import { getVocabAudioUrl } from '../../../api/vocabulary';
/** 단어장·단어 테스트 화면이 함께 쓰는 작은 조각들 (부 이미지, 발음 듣기, 아이콘) */

/** boo-varsity.png를 쓰고, 파일이 아직 없으면 기존 부 이미지로 대신합니다. */
export function Boo({ className }: { className?: string }) {
  const fallback = (event: SyntheticEvent<HTMLImageElement>) => {
    const image = event.currentTarget;
    if (image.dataset.fallback) return;
    image.dataset.fallback = '1';
    image.src = '/owls/waving.png';
  };
  return <img className={className} src="/owls/boo-varsity.png" alt="" aria-hidden="true" onError={fallback} draggable={false} />;
}

/** 목 모드에서만 쓰는 대체 발음(브라우저 음성). 실서버에서는 GET /api/audio/vocab/{wordId}를 씁니다. */
function speakInBrowser(text: string, onToast: (message: string) => void) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
    onToast('이 브라우저에서는 발음 듣기를 지원하지 않아요.');
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'pt-PT';
  window.speechSynthesis.speak(utterance);
}

/**
 * 단어 듣기. 서버 음원은 토큰이 필요해서 fetch로 받아 Blob으로 재생합니다.
 * 처음 듣는 단어는 서버가 음성을 만드는 데 몇 초 걸릴 수 있어서, 그동안 loadingId로 로딩 표시를 합니다.
 */
export function useVocabAudio(onToast: (message: string) => void) {
  const [loadingId, setLoadingId] = useState<number | null>(null);
  const playerRef = useRef<HTMLAudioElement | null>(null);
  const loadingRef = useRef<number | null>(null);
  useEffect(() => () => { playerRef.current?.pause(); if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel(); }, []);
  const play = useCallback(async (word: { id: number; word: string }) => {
    if (USE_MOCK) { speakInBrowser(word.word, onToast); return; }
    if (loadingRef.current !== null) return;
    playerRef.current?.pause();
    loadingRef.current = word.id;
    setLoadingId(word.id);
    try {
      const player = new Audio(await getVocabAudioUrl(word.id));
      playerRef.current = player;
      await player.play();
    } catch (error) {
      if (error instanceof ApiError && error.code === 503) onToast('단어 음성을 만들지 못했어요. 잠시 후 다시 시도해 주세요.');
      else if (error instanceof ApiError && error.code === 404) onToast('없는 단어예요.');
      else if (error instanceof ApiError) onToast(error.message);
      else onToast('단어 음성을 재생하지 못했어요.');
    } finally {
      loadingRef.current = null;
      setLoadingId(null);
    }
  }, [onToast]);
  return { loadingId, play };
}

/** 말풍선. 긴 단어(예: abacaxi(B) / ananás(P))는 말줄임표로 줄여 보여 줍니다. */
export function Bubble({ text, className = '' }: { text: string; className?: string }) {
  return <span className={`vocab-bubble ${className}`.trim()} title={text}><span className="vocab-bubble__text">{text}</span></span>;
}
export function ArrowRightIcon() {
  return <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
export function SpeakerIcon() {
  return <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 6.2h2.3L8.6 3.6v8.8L5.3 9.8H3z" fill="currentColor" /><path d="M10.7 5.6a3.4 3.4 0 0 1 0 4.8M12.4 3.9a5.8 5.8 0 0 1 0 8.2" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>;
}
/** "내 답: …" 표시. 건너뛴 문제는 myAnswer가 null입니다. */
export const myAnswerLabel = (myAnswer?: string | null) => myAnswer ? `내 답: ${myAnswer}` : '내 답: 건너뜀';
