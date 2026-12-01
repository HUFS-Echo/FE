import { useState } from 'react';
import { ApiErrorState, ApiLoadingState, useApi } from '../../../api/useApi';
import { SKIPPED_ANSWER, createVocabTest, getCurrentVocabTestId, getVocabTestResult } from '../../../api/vocabulary';
import { ArrowRightIcon, Boo, SpeakerIcon, speakWord } from './VocabularyParts';

type Props = { courseId: number; onBackToVocabulary: () => void; onRetest: () => void; onToast: (message: string) => void };

function compareText(correct: number, previous: number | null) {
  if (previous === null) return '첫 테스트 완료! 잘했어요.';
  const diff = correct - previous;
  if (diff > 0) return `지난번보다 ${diff}개 더 맞혔어요.`;
  if (diff === 0) return '지난번과 같은 점수예요.';
  return `지난번에는 ${previous}개 맞혔어요. 다시 도전해 봐요.`;
}

export function VocabularyResult({ courseId, onBackToVocabulary, onRetest, onToast }: Props) {
  const testId = getCurrentVocabTestId();
  const resultApi = useApi(() => testId ? getVocabTestResult(testId) : Promise.resolve(null), [testId]);
  const [starting, setStarting] = useState(false);
  const result = resultApi.data;

  async function retry(wrongOnly: boolean) {
    if (starting) return;
    setStarting(true);
    try { await createVocabTest(courseId, 10, { wrongOnly }); onRetest(); }
    catch (reason) { onToast(reason instanceof Error ? reason.message : '테스트를 만들지 못했어요.'); setStarting(false); }
  }

  return <section className="vocab vocab-result" aria-labelledby="vocab-result-title">
    <header className="page-head">
      <div>
        <p className="eyebrow">VOCABULÁRIO · TESTE</p>
        <h1 id="vocab-result-title">테스트 결과</h1>
        <p className="page-head__sub">수고했어요! 틀린 단어만 다시 볼 수 있어요.</p>
      </div>
    </header>

    {resultApi.loading && !result && <ApiLoadingState label="결과를 불러오는 중…" />}
    {resultApi.error && <ApiErrorState error={resultApi.error} onRetry={resultApi.retry} />}
    {!resultApi.loading && !resultApi.error && !result && <div className="vocab-empty" role="status">
      <Boo className="vocab-empty__boo" />
      <b>아직 본 테스트가 없어요</b>
      <p>단어 테스트를 풀면 결과가 여기에 나와요.</p>
      <button type="button" className="btn-solid" onClick={onBackToVocabulary}>단어장으로 돌아가기</button>
    </div>}

    {result && <>
      <div className="vocab-banner vocab-banner--result">
        <span className="vocab-banner__circle" aria-hidden="true" />
        <div className="vocab-banner__copy">
          <p className="vocab-banner__eyebrow">RESULTADO</p>
          <p className="vocab-score"><span className="vocab-score__num">{result.correctCount}</span><span className="vocab-score__text">/ {result.total} 맞혔어요</span></p>
          <p>{compareText(result.correctCount, result.previousCorrectCount)}</p>
          <div className="vocab-banner__actions">
            {result.wrong.length > 0
              ? <button type="button" className="vocab-banner__cta" disabled={starting} onClick={() => void retry(true)}>틀린 단어만 다시 풀기<ArrowRightIcon /></button>
              : <button type="button" className="vocab-banner__cta" disabled={starting} onClick={() => void retry(false)}>한 번 더 풀기<ArrowRightIcon /></button>}
            <button type="button" className="vocab-banner__ghost" onClick={onBackToVocabulary}>단어장으로 돌아가기</button>
          </div>
        </div>
        <div className="vocab-banner__art" aria-hidden="true"><span className="vocab-bubble">Muito bem!</span><Boo className="vocab-banner__boo" /></div>
      </div>

      {result.wrong.length > 0 && <>
        <h2 className="vocab-result__title">틀린 단어 <span>{result.wrong.length}</span></h2>
        <ul className="vocab-wrong-grid">
          {result.wrong.map((word) => <li key={word.wordId} className="vocab-wrong">
            <div>
              <p className="vocab-word__word" lang="pt">{word.word}</p>
              <p className="vocab-word__meaning"><b>{word.meaning}</b><span>{word.pos}</span></p>
              <span className="vocab-pill vocab-pill--wrong">{word.myAnswer === SKIPPED_ANSWER ? '내 답: 건너뜀' : `내 답: ${word.myAnswer}`}</span>
            </div>
            <button type="button" className="vocab-round-listen" onClick={() => speakWord(word.word, onToast)} aria-label={`${word.word} 단어 듣기`}><SpeakerIcon /></button>
          </li>)}
        </ul>
      </>}
    </>}
  </section>;
}
