import type { SyntheticEvent } from 'react';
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

/** 브라우저 speechSynthesis로 포르투갈어 발음을 재생합니다. */
export function speakWord(text: string, onToast: (message: string) => void) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
    onToast('이 브라우저에서는 발음 듣기를 지원하지 않아요.');
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'pt-PT';
  window.speechSynthesis.speak(utterance);
}

export function ArrowRightIcon() {
  return <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
export function SpeakerIcon() {
  return <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 6.2h2.3L8.6 3.6v8.8L5.3 9.8H3z" fill="currentColor" /><path d="M10.7 5.6a3.4 3.4 0 0 1 0 4.8M12.4 3.9a5.8 5.8 0 0 1 0 8.2" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>;
}
