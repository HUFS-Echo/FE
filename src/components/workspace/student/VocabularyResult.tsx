import { useMemo } from 'react';
import { getStoredVocabResult } from '../../../api/vocabulary';
import { ArrowRightIcon, Boo, SpeakerIcon, myAnswerLabel, useVocabAudio } from './VocabularyParts';

type Props = { onBackToVocabulary: () => void; /** 같은 주차로 새 테스트를 시작합니다. */ onRetest: (week: number | null) => void; onToast: (message: string) => void };

/** 지난번과 비교하는 문구. 처음 본 시험(previousCorrect가 null)이면 문구를 숨깁니다. */
function compareText(correct: number, previous: number | null) {
  if (previous === null) return null;
  const diff = correct - previous;
  if (diff > 0) return `지난번보다 ${diff}개 더 맞혔어요.`;
  if (diff === 0) return '지난번과 같은 점수예요.';
  return `지난번에는 ${previous}개 맞혔어요. 다시 도전해 봐요.`;
}

export function VocabularyResult({ onBackToVocabulary, onRetest, onToast }: Props) {
  // 결과는 테스트를 마칠 때 서버에 한 번 저장하고, 화면은 그때 받은 응답을 보여 줍니다(새로고침해도 유지).
  const stored = useMemo(() => getStoredVocabResult(), []);
  const audio = useVocabAudio(onToast);
  const result = stored?.result ?? null;
  // 서버가 돌려주는 틀린 단어 목록은 이전 시험의 것도 포함하므로, 이번 테스트에서 틀린 단어만 골라 보여 줍니다.
  const wrong = useMemo(() => (stored ? stored.result.mistakes.words.filter((word) => stored.wrongIds.includes(word.id)) : []), [stored]);
  const compare = result ? compareText(result.correct, result.previousCorrect) : null;

  return <section className="vocab vocab-result" aria-labelledby="vocab-result-title">
    <header className="page-head">
      <div>
        <p className="eyebrow">VOCABULÁRIO · TESTE</p>
        <h1 id="vocab-result-title">테스트 결과</h1>
        <p className="page-head__sub">수고했어요! 틀린 단어만 다시 볼 수 있어요.</p>
      </div>
    </header>

    {!result && <div className="vocab-empty" role="status">
      <Boo className="vocab-empty__boo" />
      <b>아직 본 테스트가 없어요</b>
      <p>단어 테스트를 풀면 결과가 여기에 나와요.</p>
      <button type="button" className="btn-solid" onClick={onBackToVocabulary}>단어장으로 돌아가기</button>
    </div>}

    {result && stored && <>
      <div className="vocab-banner vocab-banner--result">
        <span className="vocab-banner__circle" aria-hidden="true" />
        <div className="vocab-banner__copy">
          <p className="vocab-banner__eyebrow">RESULTADO</p>
          <p className="vocab-score"><span className="vocab-score__num">{result.correct}</span><span className="vocab-score__text">/ {result.total} 맞혔어요</span></p>
          {compare && <p>{compare}</p>}
          <div className="vocab-banner__actions">
            <button type="button" className="vocab-banner__cta" onClick={() => onRetest(stored.week)}>한 번 더 풀기<ArrowRightIcon /></button>
            <button type="button" className="vocab-banner__ghost" onClick={onBackToVocabulary}>단어장으로 돌아가기</button>
          </div>
        </div>
        <div className="vocab-banner__art" aria-hidden="true"><span className="vocab-bubble">Muito bem!</span><Boo className="vocab-banner__boo" /></div>
      </div>

      {wrong.length > 0 && <>
        <h2 className="vocab-result__title">틀린 단어 <span>{wrong.length}</span></h2>
        <ul className="vocab-wrong-grid">
          {wrong.map((word) => <li key={word.id} className="vocab-wrong">
            <div>
              <p className="vocab-word__word" lang="pt">{word.word}</p>
              <p className="vocab-word__meaning"><b>{word.meaning}</b><span>{word.pos}</span></p>
              <span className="vocab-pill vocab-pill--wrong">{myAnswerLabel(word.myAnswer)}</span>
            </div>
            <button type="button" className="vocab-round-listen" disabled={audio.loadingId === word.id} aria-busy={audio.loadingId === word.id} onClick={() => void audio.play(word)} aria-label={`${word.word} 단어 듣기`}>{audio.loadingId === word.id ? <span className="vocab-round-listen__dots" aria-hidden="true">…</span> : <SpeakerIcon />}</button>
          </li>)}
        </ul>
      </>}
    </>}
  </section>;
}
