import { useEffect, useMemo, useState } from 'react';
import { answerCustomPractice, getCustomPractice, getCustomPracticeProgress, saveCustomPracticeProgress } from '../../../api/customPractice';
import { getCorrections } from '../../../api/corrections';
import type { Correction, CustomPracticeQuestion } from '../../../api/types';
import { ApiEmptyState, ApiErrorState, ApiLoadingState, useApi } from '../../../api/useApi';

type Props = { practiceId: number; /** 교정 기록으로(시작한 주차·자유 연습 탭으로 돌아갑니다) */ onBack: (week?: number | 'free' | null) => void };
type PracticeQuestion = { id: string; prompt: string; instruction: string; choices: string[]; answer: string; explanation: string; tag: string; courseTitle: string; correctionId?: number };
function mapQuestions(source: CustomPracticeQuestion[]): PracticeQuestion[] {
  return source.map((item) => ({ id: String(item.questionId), prompt: item.sentence, instruction: item.instruction, choices: item.choices, answer: item.answer ?? item.choices[0] ?? '', explanation: item.explanation, tag: item.tag, courseTitle: item.courseTitle, correctionId: item.correctionId }));
}
const pad = (value: number) => String(value).padStart(2, '0');

/**
 * 주차 맞춤 연습(보기 선택형). 보기를 고르면 바로 채점하고 정답·해설을 보여 줍니다.
 * B9/B10 명세는 원래 "문장 다시 쓰기(입력형)"이지만 이번 디자인은 보기 선택형이에요(choices·explanation은 프론트 제안 필드).
 */
export function CustomPractice({ practiceId, onBack }: Props) {
  const customApi = useApi(() => getCustomPractice(practiceId), [practiceId]);
  const restoredProgress = getCustomPracticeProgress(practiceId);
  const questions = useMemo(() => customApi.data?.questions ? mapQuestions(customApi.data.questions) : [], [customApi.data]);
  const week = customApi.data?.week ?? null;
  // 이 문제를 만든 교정(오답 줄): correctionId로 찾고, 없으면 같은 실수 유형(tag)의 교정을 씁니다.
  const sourceApi = useApi(() => week === 'free' ? getCorrections({ freeOnly: true }) : week != null ? getCorrections({ week }) : Promise.resolve(null), [week]);
  const [index, setIndex] = useState(() => restoredProgress?.index ?? 0);
  const [checkedAnswers, setCheckedAnswers] = useState<Record<string, string>>(() => restoredProgress?.checkedAnswers ?? {});
  const [finished, setFinished] = useState(() => restoredProgress?.finished ?? false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<Error | null>(null);
  const current = questions[index];
  useEffect(() => { saveCustomPracticeProgress(practiceId, { index, selected: current ? checkedAnswers[current.id] ?? null : null, checkedAnswers, finished }); }, [practiceId, index, checkedAnswers, finished, current]);
  useEffect(() => { const refresh = () => customApi.retry(); window.addEventListener('hufs-demo-change', refresh); return () => window.removeEventListener('hufs-demo-change', refresh); }, [customApi.retry]);

  const picked = current ? checkedAnswers[current.id] : undefined;
  const isChecked = picked !== undefined;
  const isCorrect = current ? picked === current.answer : false;
  const correctCount = questions.filter((question) => checkedAnswers[question.id] === question.answer).length;
  const progress = questions.length ? (finished ? 100 : ((index + (isChecked ? 1 : 0)) / questions.length) * 100) : 0;
  const weekLabel = week === 'free' ? '자유 연습' : week != null ? `${week}주차` : '';
  const sourceOf = (question: PracticeQuestion): Correction | undefined => {
    const list = sourceApi.data?.items ?? [];
    return list.find((item) => item.correctionId === question.correctionId) ?? list.find((item) => item.tag === question.tag);
  };

  /** 보기를 고르면 바로 채점합니다. */
  async function choose(choice: string) {
    if (!current || isChecked || busy) return;
    setActionError(null); setBusy(true);
    try { await answerCustomPractice(practiceId, Number(current.id), choice); setCheckedAnswers((previous) => ({ ...previous, [current.id]: choice })); }
    catch (reason) { setActionError(reason instanceof Error ? reason : new Error('답안을 확인하지 못했어요.')); }
    finally { setBusy(false); }
  }
  function moveForward() {
    if (!current || !isChecked) return;
    if (index === questions.length - 1) { setFinished(true); return; }
    setIndex((value) => value + 1);
  }
  function moveBack() { if (index > 0) setIndex((value) => value - 1); }
  const goBack = () => onBack(week);

  if (customApi.loading) return <ApiLoadingState label="맞춤 연습 문제를 불러오는 중…" />;
  if (customApi.error) return <ApiErrorState error={customApi.error} onRetry={() => window.dispatchEvent(new Event('hufs-demo-change'))} />;
  if (!customApi.data) return <ApiEmptyState message="맞춤 연습 세트를 찾을 수 없어요." />;
  const source = current ? sourceOf(current) : undefined;
  return (
    <div className="custom-practice">
      <div className="custom-practice__top">
        <button type="button" className="back-link" onClick={goBack}>
          <BackIcon /> 교정 기록으로
        </button>
      </div>

      {!questions.length ? (
        <section className="custom-practice__empty">
          <span className="eyebrow">PERSONAL REVIEW</span>
          <h1>아직 맞춤 문제를 만들 수 없어요</h1>
          <p>교정 기록에 문제가 쌓이면 오류 유형에 맞춘 새 문제를 풀 수 있어요.</p>
          <button type="button" className="btn-solid" onClick={goBack}>교정 기록으로 돌아가기</button>
        </section>
      ) : finished ? (
        <>
          <header className="custom-practice__hero custom-practice__hero--complete">
            <div>
              <span className="eyebrow">PERSONAL REVIEW · COMPLETE</span>
              <h1>맞춤 연습을 마쳤어요</h1>
              <p>문항별 정답과 해설을 확인해 보세요. 이번 결과는 저장되지 않습니다.</p>
            </div>
            <div className="custom-practice__score" aria-label={`정답 ${correctCount}개, 전체 ${questions.length}문제`}>
              <b>{correctCount}<small> / {questions.length}</small></b>
              <span>정답</span>
            </div>
          </header>

          <section className="custom-practice__results" aria-label="맞춤 연습 결과와 해설">
            {questions.map((question, questionIndex) => {
              const answer = checkedAnswers[question.id];
              const answerIsCorrect = answer === question.answer;
              return (
                <article className="custom-practice__result-row" key={question.id}>
                  <span
                    className={`custom-practice__result-mark ${answerIsCorrect ? 'is-correct' : 'is-wrong'}`}
                    aria-label={answerIsCorrect ? '정답' : '오답'}
                  >
                    {answerIsCorrect ? '✓' : '×'}
                  </span>
                  <div className="custom-practice__result-content">
                    <b>{questionIndex + 1}번 · {question.tag} · {question.courseTitle}</b>
                    <p className="custom-practice__result-prompt">{question.prompt}</p>
                    <p className="custom-practice__result-answer">
                      <span>내 답</span>
                      <strong className={answerIsCorrect ? 'is-correct' : 'is-wrong'}>{answer}</strong>
                      {!answerIsCorrect && <><span>정답</span><strong className="is-correct">{question.answer}</strong></>}
                    </p>
                    <p className="custom-practice__result-explanation">{question.explanation}</p>
                  </div>
                </article>
              );
            })}
          </section>

          <div className="custom-practice__actions">
            <button type="button" className="btn-solid" onClick={goBack}>맞춤 연습 마치기</button>
          </div>
        </>
      ) : current ? (
        <>
          <header className="custom-practice__head">
            <div>
              <span className="eyebrow">PERSONAL REVIEW{weekLabel ? ` · ${weekLabel}` : ''}</span>
              <h1>{weekLabel ? `${weekLabel} 맞춤 연습` : '맞춤 연습'}</h1>
              <p>{week === 'free' ? '자유 연습에서 틀린 문제를 바탕으로 AI가 만든 새 문제예요.' : weekLabel ? `${weekLabel}에 틀린 문제를 바탕으로 AI가 만든 새 문제예요.` : '틀린 문제를 바탕으로 AI가 만든 새 문제예요.'}</p>
            </div>
            <span className="custom-practice__score-pill" aria-live="polite">맞힌 문제 {correctCount}</span>
          </header>

          <div className="custom-practice__progress-row"><b>{pad(index + 1)} / {pad(questions.length)}</b></div>
          <div className="custom-practice__progress-track custom-practice__progress-track--thick" role="progressbar" aria-label="맞춤 연습 진행률" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
            <i style={{ width: `${progress}%` }} />
          </div>

          <section className="custom-practice__question custom-practice__card">
            <div className="custom-practice__chips"><span className="custom-practice__tag">{current.tag}</span><span className="custom-practice__same">같은 실수 유형</span></div>
            {source && <p className="custom-practice__source"><span className="strike" lang="pt">{source.original}</span><ArrowIcon /><b lang="pt">{source.corrected}</b></p>}
            <p className="custom-practice__instruction">{current.instruction}</p>
            <div className="custom-practice__boo"><img src="/owls/boo-writing.png" alt="" aria-hidden="true" draggable={false} /><div className="custom-practice__bubble"><span>Boo · 제시문</span><p lang="pt">{current.prompt}</p></div></div>
            <div className="custom-practice__choices custom-practice__choices--list" role="group" aria-label="보기">
              {current.choices.map((choice, choiceIndex) => {
                const isPicked = picked === choice;
                const isRightChoice = isChecked && choice === current.answer;
                const isWrongChoice = isChecked && isPicked && !isCorrect;
                const className = ['custom-practice__choice', isPicked && 'is-selected', isRightChoice && 'is-correct', isWrongChoice && 'is-wrong'].filter(Boolean).join(' ');
                return (
                  <button type="button" className={className} key={choice} onClick={() => void choose(choice)} disabled={isChecked || busy} aria-pressed={isPicked}>
                    <span className="custom-practice__choice-letter">{String.fromCharCode(65 + choiceIndex)}</span>
                    <span lang="pt">{choice}</span>
                    {isRightChoice && <b className="custom-practice__choice-label">{isPicked ? '정답 · 내 답' : '정답'}</b>}
                    {isWrongChoice && <b className="custom-practice__choice-label is-wrong">내 답</b>}
                  </button>
                );
              })}
            </div>

            {isChecked && (
              <div className={`custom-practice__explain ${isCorrect ? 'is-correct' : 'is-wrong'}`} role="status">
                <b>{isCorrect ? '정답이에요!' : '아쉬워요. 정답을 확인해 보세요.'}</b>
                <span>해설</span>
                <p>{current.explanation}</p>
              </div>
            )}
            {actionError && <ApiErrorState error={actionError} onRetry={() => setActionError(null)} />}
          </section>

          <div className="custom-practice__nav">
            <button type="button" className="btn-ghost" onClick={moveBack} disabled={index === 0}><BackIcon /> 이전 문제</button>
            <button type="button" className="btn-solid" onClick={moveForward} disabled={!isChecked}>{index === questions.length - 1 ? '결과 보기' : '다음 문제'}<ArrowIcon /></button>
          </div>
          <p className="custom-practice__note">화면 데모 · 맞춤 연습의 답안과 결과는 저장되지 않습니다.</p>
        </>
      ) : null}
    </div>
  );
}

function BackIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M10.5 3 5.5 8l5 5M6 8h7" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
