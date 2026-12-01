import { useCallback, useEffect, useState } from 'react';
import { ApiErrorState, ApiLoadingState } from '../../../api/useApi';
import { answerVocabTest, createVocabTest, getCurrentVocabTestId, getVocabTest, type VocabTestSnapshot } from '../../../api/vocabulary';
import { ArrowRightIcon, Boo } from './VocabularyParts';

type Props = { courseId: number; onQuit: () => void; onFinish: () => void };
const LETTERS = ['A', 'B', 'C', 'D'];

export function VocabularyTest({ courseId, onQuit, onFinish }: Props) {
  const [test, setTest] = useState<VocabTestSnapshot | null>(null);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // 진행 중인 테스트가 있으면 이어서 풀고, 없거나 이미 끝났으면 새 테스트를 만듭니다.
  useEffect(() => {
    let active = true;
    setError(null);
    (async () => {
      const currentId = getCurrentVocabTestId();
      let snapshot = currentId ? await getVocabTest(currentId) : null;
      if (snapshot && Object.keys(snapshot.answers).length >= snapshot.questions.length) snapshot = null;
      if (!snapshot) {
        const created = await createVocabTest(courseId, 10);
        snapshot = { testId: created.testId, questions: created.questions, answers: {} };
      }
      if (!active) return;
      const answered = Object.keys(snapshot.answers).length;
      setTest(snapshot);
      setIndex(Math.min(answered, snapshot.questions.length - 1));
    })().catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason : new Error('단어 테스트를 불러오지 못했어요.')); });
    return () => { active = false; };
  }, [courseId, attempt]);

  const question = test?.questions[index];
  const result = question ? test?.answers[String(question.questionId)] : undefined;
  const answered = result !== undefined;
  const total = test?.questions.length ?? 0;
  const isLastQuestion = index >= total - 1;
  const correctCount = test ? Object.values(test.answers).filter((item) => item.correct).length : 0;

  const submit = useCallback(async (answer: string) => {
    if (!test || !question || busy || test.answers[String(question.questionId)]) return null;
    setBusy(true);
    try {
      const response = await answerVocabTest(test.testId, question.questionId, answer);
      setTest((current) => current && { ...current, answers: { ...current.answers, [String(question.questionId)]: { ...response, answer } } });
      return response;
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('답을 저장하지 못했어요.'));
      return null;
    } finally { setBusy(false); }
  }, [busy, question, test]);

  const goNext = useCallback(() => { if (isLastQuestion) onFinish(); else setIndex((value) => value + 1); }, [isLastQuestion, onFinish]);

  async function skip() {
    const response = await submit('');
    if (response) goNext();
  }

  // 키보드: 1~4로 보기 선택, 선택 후 Enter로 다음 문제
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && ['BUTTON', 'A', 'INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (!question) return;
      if (!answered && /^[1-4]$/.test(event.key)) { const choice = question.choices[Number(event.key) - 1]; if (choice) { event.preventDefault(); void submit(choice); } }
      else if (answered && event.key === 'Enter') { event.preventDefault(); goNext(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [answered, goNext, question, submit]);

  return <section className="vocab vocab-test" aria-labelledby="vocab-test-title">
    <header className="page-head">
      <div>
        <p className="eyebrow">VOCABULÁRIO · TESTE</p>
        <h1 id="vocab-test-title">단어 테스트</h1>
        <p className="page-head__sub">뜻을 보고 알맞은 포르투갈어 단어를 골라보세요.</p>
      </div>
      <button type="button" className="btn-ghost" onClick={onQuit}>그만하기</button>
    </header>

    {error && <ApiErrorState error={error} onRetry={() => { setTest(null); setAttempt((value) => value + 1); }} />}
    {!test && !error && <ApiLoadingState label="단어 테스트를 준비하는 중…" />}

    {test && question && <>
      <div className="vocab-progress">
        <div className="vocab-progress__row"><span>{index + 1} / {total}</span><span>맞힌 문제 {correctCount}</span></div>
        <div className="vocab-progress__bar" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={index + (answered ? 1 : 0)} aria-label="테스트 진행률"><span style={{ width: `${((index + (answered ? 1 : 0)) / total) * 100}%` }} /></div>
      </div>

      <div className="vocab-question">
        <div className="vocab-question__head">
          <div>
            <p className="vocab-question__eyebrow">QUESTION {String(index + 1).padStart(2, '0')}</p>
            <p className="vocab-question__ask">이 뜻의 단어는?</p>
            <h2 className="vocab-question__meaning">{question.meaning}</h2>
            <p className="vocab-question__meta">{question.meta}</p>
          </div>
          <div className="vocab-question__art" aria-hidden="true"><span className="vocab-bubble">Qual é?</span><Boo className="vocab-question__boo" /></div>
        </div>

        <div className="vocab-choices" role="group" aria-label="보기">
          {question.choices.map((choice, choiceIndex) => {
            const isCorrect = answered && choice === result.correctAnswer;
            const isMineWrong = answered && !result.correct && choice === result.answer;
            const state = isCorrect ? ' is-correct' : isMineWrong ? ' is-wrong' : '';
            return <button key={choice} type="button" className={`vocab-choice${state}`} aria-disabled={answered} aria-keyshortcuts={String(choiceIndex + 1)} onClick={() => { if (!answered) void submit(choice); }}>
              <span className="vocab-choice__letter" aria-hidden="true">{LETTERS[choiceIndex]}</span>
              <span className="vocab-choice__word" lang="pt">{choice}</span>
              {isCorrect && <span className="vocab-choice__tag">정답이에요!</span>}
              {isMineWrong && <span className="vocab-choice__tag">아쉬워요</span>}
            </button>;
          })}
        </div>

        {answered && <div className={`vocab-explain${result.correct ? ' is-correct' : ' is-wrong'}`} role="status">
          <b>✓ {result.explanation.word} — {result.explanation.meaning}{result.explanation.posLabel ? ` (${result.explanation.posLabel})` : ''}</b>
          {result.explanation.example && <p><span lang="pt">{result.explanation.example}</span>{result.explanation.exampleKo ? ` · ${result.explanation.exampleKo}` : ''}</p>}
        </div>}
      </div>

      <div className="vocab-test__actions">
        <button type="button" className="btn-ghost" disabled={answered || busy} onClick={() => void skip()}>건너뛰기</button>
        <button type="button" className="btn-solid" disabled={!answered} onClick={goNext}>{isLastQuestion ? '결과 보기' : '다음 문제'}<ArrowRightIcon /></button>
      </div>
      <p className="vocab-test__note">오답은 자동으로 '틀렸던 단어'에 모여요.</p>
    </>}
  </section>;
}
