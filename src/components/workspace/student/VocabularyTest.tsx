import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../../api/client';
import { ApiErrorState, ApiLoadingState } from '../../../api/useApi';
import { clearVocabProgress, createVocabTest, getVocabProgress, saveStoredVocabResult, saveVocabProgress, submitVocabResult, type VocabProgress } from '../../../api/vocabulary';
import { ArrowRightIcon, Boo } from './VocabularyParts';

type Props = { week: number | null; onQuit: () => void; onFinish: () => void };
const LETTERS = ['A', 'B', 'C', 'D'];

export function VocabularyTest({ week, onQuit, onFinish }: Props) {
  const [progress, setProgress] = useState<VocabProgress | null>(null);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<Error | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  // 이 주차에 풀던 테스트가 있으면 이어서 풀고, 없으면 새 테스트를 받습니다(서버가 부를 때마다 새로 섞어 줍니다).
  useEffect(() => {
    let active = true;
    setError(null);
    (async () => {
      const saved = getVocabProgress(week);
      // 같은 주차(전체 포함)에 풀던 테스트가 남아 있으면 이어서 풉니다. 다른 주차는 각자 따로 시작하고 이어 풉니다(결과를 저장하면 그 주차 기록만 지워집니다).
      let next: VocabProgress | null = saved && saved.questions.length > 0 ? saved : null;
      if (!next) {
        const created = await createVocabTest(week);
        if (!created.questions.length) throw new Error('출제할 단어가 없어요.');
        next = { week, questions: created.questions, answers: {} };
        saveVocabProgress(next);
      }
      if (!active) return;
      setProgress(next);
      setIndex(Math.min(next.index ?? Object.keys(next.answers).length, next.questions.length - 1));
    })().catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason : new Error('단어 테스트를 불러오지 못했어요.')); });
    return () => { active = false; };
  }, [week, attempt]);

  const questions = progress?.questions ?? [];
  const total = questions.length;
  const question = questions[index];
  const selected = progress?.answers[String(index)];
  const answered = selected !== undefined;
  const isLastQuestion = index >= total - 1;
  const correctCount = questions.filter((item, itemIndex) => progress?.answers[String(itemIndex)] === item.answerIndex).length;

  // 마지막까지 풀면 결과를 서버에 한 번만 보냅니다. 채점은 화면에서 합니다.
  const finish = useCallback(async (current: VocabProgress) => {
    if (saving) return;
    setSaving(true);
    setSaveError(null);
    const wrong: { wordId: number; myAnswer: string | null }[] = [];
    const correctWordIds: number[] = [];
    current.questions.forEach((item, itemIndex) => {
      const picked = current.answers[String(itemIndex)];
      if (picked === item.answerIndex) correctWordIds.push(item.wordId);
      else wrong.push({ wordId: item.wordId, myAnswer: picked == null ? null : item.options[picked] ?? null });
    });
    try {
      const result = await submitVocabResult({ week: current.week, wrong, correctWordIds });
      saveStoredVocabResult({ week: current.week, result, wrongIds: wrong.map((item) => item.wordId) });
      clearVocabProgress(current.week);
      onFinish();
    } catch (reason) {
      setSaveError(reason instanceof ApiError || reason instanceof Error ? reason.message : '결과를 저장하지 못했어요.');
      setSaving(false);
    }
  }, [onFinish, saving]);

  const commit = useCallback((value: number | null) => {
    if (!progress || progress.answers[String(index)] !== undefined) return null;
    const next: VocabProgress = { ...progress, answers: { ...progress.answers, [String(index)]: value }, index };
    saveVocabProgress(next);
    setProgress(next);
    return next;
  }, [index, progress]);

  // 어느 문제를 보고 있었는지도 저장해 두어, 나갔다 오거나 새로고침해도 그 문제에서 이어집니다.
  const moveTo = useCallback((nextIndex: number, current: VocabProgress) => {
    saveVocabProgress({ ...current, index: nextIndex });
    setProgress((value) => value && { ...value, index: nextIndex });
    setIndex(nextIndex);
  }, []);

  const goNext = useCallback(() => {
    if (!progress) return;
    if (isLastQuestion) void finish(progress); else moveTo(index + 1, progress);
  }, [finish, index, isLastQuestion, moveTo, progress]);

  function skip() {
    const next = commit(null);
    if (!next) return;
    if (isLastQuestion) void finish(next); else moveTo(index + 1, next);
  }

  // 키보드: 1~4로 보기 선택, 선택 후 Enter로 다음 문제
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && ['BUTTON', 'A', 'INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (!question) return;
      if (!answered && /^[1-4]$/.test(event.key)) { const choice = Number(event.key) - 1; if (choice < question.options.length) { event.preventDefault(); commit(choice); } }
      else if (answered && event.key === 'Enter') { event.preventDefault(); goNext(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [answered, commit, goNext, question]);

  const answerWord = question ? question.options[question.answerIndex] : '';
  const isCorrect = answered && selected === question?.answerIndex;

  return <section className="vocab vocab-test" aria-labelledby="vocab-test-title">
    <header className="page-head">
      <div>
        <p className="eyebrow">VOCABULÁRIO · TESTE</p>
        <h1 id="vocab-test-title">단어 테스트</h1>
        <p className="page-head__sub">뜻을 보고 알맞은 포르투갈어 단어를 골라보세요.</p>
      </div>
      <button type="button" className="btn-ghost" onClick={onQuit}>그만하기</button>
    </header>

    {error && <ApiErrorState error={error} onRetry={() => { setProgress(null); setAttempt((value) => value + 1); }} />}
    {!progress && !error && <ApiLoadingState label="단어 테스트를 준비하는 중…" />}

    {progress && question && <>
      <div className="vocab-progress">
        <div className="vocab-progress__row"><span>{index + 1} / {total}</span><span>맞힌 문제 {correctCount}</span></div>
        <div className="vocab-progress__bar" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={index + (answered ? 1 : 0)} aria-label="테스트 진행률"><span style={{ width: `${((index + (answered ? 1 : 0)) / total) * 100}%` }} /></div>
      </div>

      <div className="vocab-question">
        <div className="vocab-question__head">
          <div>
            <p className="vocab-question__eyebrow">QUESTION {String(index + 1).padStart(2, '0')}</p>
            <p className="vocab-question__ask">이 뜻의 단어는?</p>
            <h2 className={`vocab-question__meaning${question.meaning.length > 10 ? ' is-long' : ''}`}>{question.meaning}</h2>
            <p className="vocab-question__meta">{question.pos} · {question.week}주차</p>
          </div>
          <div className="vocab-question__art" aria-hidden="true"><span className="vocab-bubble">Qual é?</span><Boo className="vocab-question__boo" /></div>
        </div>

        <div className="vocab-choices" role="group" aria-label="보기">
          {question.options.map((option, optionIndex) => {
            const isAnswer = answered && optionIndex === question.answerIndex;
            const isMineWrong = answered && selected === optionIndex && optionIndex !== question.answerIndex;
            const state = isAnswer ? ' is-correct' : isMineWrong ? ' is-wrong' : '';
            return <button key={`${optionIndex}-${option}`} type="button" className={`vocab-choice${state}`} aria-disabled={answered} aria-keyshortcuts={String(optionIndex + 1)} onClick={() => { if (!answered) commit(optionIndex); }}>
              <span className="vocab-choice__letter" aria-hidden="true">{LETTERS[optionIndex]}</span>
              <span className="vocab-choice__word" lang="pt">{option}</span>
              {isAnswer && <span className="vocab-choice__tag">정답이에요!</span>}
              {isMineWrong && <span className="vocab-choice__tag">아쉬워요</span>}
            </button>;
          })}
        </div>

        {answered && <div className={`vocab-explain${isCorrect ? ' is-correct' : ' is-wrong'}`} role="status">
          <b>✓ {answerWord} — {question.meaning} ({question.pos})</b>
        </div>}
      </div>

      {saveError && <p className="vocab-test__error" role="alert">결과를 저장하지 못했어요. {saveError} 다시 시도해 주세요.</p>}
      <div className="vocab-test__actions">
        <button type="button" className="btn-ghost" disabled={answered || saving} onClick={skip}>건너뛰기</button>
        <button type="button" className="btn-solid" disabled={!answered || saving} onClick={goNext}>{saving ? '저장하는 중…' : isLastQuestion ? '결과 보기' : '다음 문제'}<ArrowRightIcon /></button>
      </div>
      <p className="vocab-test__note">오답은 자동으로 '틀렸던 단어'에 모여요.</p>
    </>}
  </section>;
}
