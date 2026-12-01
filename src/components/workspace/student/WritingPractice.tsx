import { useEffect, useRef, useState } from 'react';
import { buildPracticeSummary, getPracticeSet, practiceWeekLabel, submitPracticeSet } from '../../../api/practiceSets';
import { PracticeLoading, PracticeOpenError } from './PracticeOpenState';
import type { PracticeSummary as ApiPracticeSummary, Question, SubmitResponse } from '../../../api/types';
import { ApiEmptyState, ApiErrorState, ApiLoadingState, useApi } from '../../../api/useApi';
import type { SummaryData } from './PracticeSummary';
import { ChoiceTag, NoAnswer, PracticeReview, buildReviewResult, collectWrongLines, type ReviewResult } from './PracticeReview';
import './WritingPractice.css';

type Props = { onBack: () => void; onComplete: (data: SummaryData) => void; onToast: (message: string) => void; setId?: number | string; /** 주차 목록 "복습하기"로 연 주차 복습 문제 */ reviewOpen?: { week?: number } | null };
type WritingQuestion = Question & { label: string; instruction: string; prompt: string; promptType: 'boo' | 'reading'; promptLabel: string; responseType: 'text' | 'choice'; placeholder: string };
const DEFAULT_SET_ID = 2;
export function mapWritingQuestion(question: Question, index: number): WritingQuestion { return mapQuestion(question, index); }
function mapQuestion(question: Question, index: number): WritingQuestion {
  const promptType = question.promptType === 'boo' ? 'boo' : 'reading';
  return { ...question, label: question.typeLabel ?? `문항 ${index + 1}`, instruction: question.instruction ?? '글을 읽고 답을 작성하세요.', prompt: question.sentence, promptType, promptLabel: promptType === 'boo' ? 'Boo' : '읽을 글', responseType: question.answerType === 'CHOICE' || Boolean(question.choices?.length) ? 'choice' : 'text', placeholder: question.answerType === 'CHOICE' || question.choices?.length ? '' : '여기에 답을 적어 보세요' };
}
function toSummary(weekLabel: string, questions: WritingQuestion[], b6: SubmitResponse, b7: ApiPracticeSummary, answeredCount: number, attemptId: string): SummaryData {
  // "오늘 틀린 문제": 서버 교정을 그대로 쓰고, 교정이 없는 틀린 문항은 내 답 → 정답으로 덧붙입니다.
  const corrections = collectWrongLines(questions, b6, (result) => ({ original: result.myAnswer, corrected: result.answer }));
  return { subject: 'writing', weekLabel, title: b7.title || 'Muito bem!', message: '작문·독해 5문항을 풀고 예시 답안과 해설을 확인했어요.', stats: [{ label: '제출 문항', value: String(b6.summary.total), suffix: `/ ${b6.summary.total}` }, { label: '작성 답변', value: String(answeredCount), suffix: '문항' }, { label: '연습 시간', value: String(b6.summary.elapsedMinutes), suffix: '분' }], corrections, responseData: { results: b6.results, completion: b7 }, attemptId };
}

/** 제시문: 풀 때와 해설 볼 때 같은 모양을 씁니다. */
export function WritingPrompt({ question }: { question: WritingQuestion }) {
  return question.promptType === 'boo'
    ? <article className="writing-flow__boo-prompt"><img src="/owls/boo-writing.png" alt="" aria-hidden="true" draggable={false} /><div className="writing-flow__bubble"><span>{question.promptLabel}</span><p lang="pt">{question.prompt}</p></div></article>
    : <article className="writing-flow__reading-prompt"><span>{question.promptLabel}</span><p lang="pt">{question.prompt}</p></article>;
}

type AnswerProps = { question: WritingQuestion; value: string; busy?: boolean; onChange?: (value: string) => void; review?: ReviewResult };
/** 답안 영역. review가 있으면 같은 모양을 읽기 전용으로 보여 주고 정답·내 답을 표시합니다. */
export function WritingAnswer({ question, value, busy = false, onChange, review }: AnswerProps) {
  if (question.responseType === 'choice') {
    if (review) return <fieldset className="writing-flow__answer writing-flow__answer--choices practice-review__readonly"><legend>응답 선택</legend><div className="writing-flow__choice-list">{question.choices?.map((option) => {
      const selected = value === option; const isAnswer = option === review.correctAnswer; const wrongPick = selected && !isAnswer;
      return <div key={option} className={`writing-flow__choice${selected ? ' is-selected' : ''}${isAnswer ? ' practice-review__choice is-correct' : wrongPick ? ' practice-review__choice is-wrong' : ''}`}><span className="writing-flow__radio" aria-hidden="true">{selected && <i />}</span><span>{option}</span>{isAnswer && <ChoiceTag kind="correct" />}{wrongPick && <ChoiceTag kind="mine" />}</div>;
    })}</div>{!value && <NoAnswer />}</fieldset>;
    return <fieldset className="writing-flow__answer writing-flow__answer--choices" disabled={busy}><legend>응답 선택</legend><div className="writing-flow__choice-list">{question.choices?.map((option) => <button key={option} type="button" className={`writing-flow__choice${value === option ? ' is-selected' : ''}`} aria-pressed={value === option} onClick={() => onChange?.(option)}><span className="writing-flow__radio" aria-hidden="true">{value === option && <i />}</span><span>{option}</span></button>)}</div></fieldset>;
  }
  if (review) return <div className="writing-flow__answer practice-review__readonly"><span className="practice-review__answer-label">내 답변</span>{value.trim() ? <textarea value={value} readOnly rows={Math.max(2, Math.ceil(value.length / 60))} aria-label="내 답변" className="practice-review__readonly-input" /> : <NoAnswer />}</div>;
  return <div className="writing-flow__answer"><label htmlFor="writing-flow-answer">내 답변</label><textarea id="writing-flow-answer" value={value} onChange={(event) => onChange?.(event.target.value)} placeholder={question.placeholder} autoComplete="off" autoCapitalize="sentences" spellCheck={false} rows={4} /></div>;
}

export function WritingPractice({ onBack, onComplete, onToast, setId = DEFAULT_SET_ID, reviewOpen = null }: Props) {
  // "복습하기"로 열면 주차 복습 문제(POST /api/lessons/{lessonId}/review), 아니면 주차·자유 연습 문제를 엽니다.
  const { data: set, loading, error, retry } = useApi(() => getPracticeSet(setId, 'writing', reviewOpen ? { review: true, week: reviewOpen.week } : {}), [setId, Boolean(reviewOpen), reviewOpen?.week]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState<SubmitResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<Error | null>(null);
  const startedAt = useRef(Date.now());
  const questions = (set?.questions ?? []).map(mapQuestion);
  useEffect(() => { const refresh = () => retry(); window.addEventListener('hufs-demo-change', refresh); return () => window.removeEventListener('hufs-demo-change', refresh); }, [retry]);
  if (loading) return <PracticeLoading subjectLabel="작문·독해" review={Boolean(reviewOpen)} />;
  if (error) return <PracticeOpenError error={error} onRetry={retry} onBack={onBack} />;
  if (!questions.length) return <ApiEmptyState message="아직 연습 문항이 없어요." />;
  const weekLabel = practiceWeekLabel(set);
  const review = submitted ?? set?.submitted ?? null;
  const total = questions.length;
  const current = questions[Math.min(index, total - 1)];
  const answer = answers[index] ?? '';
  const lastQuestion = index === total - 1;
  function setAnswer(value: string) { setAnswers((previous) => questions.map((_, answerIndex) => answerIndex === index ? value : previous[answerIndex] ?? '')); }
  function goToQuestion(nextIndex: number) { setIndex(Math.max(0, Math.min(total - 1, nextIndex))); }
  function continuePractice() {
    if (!answer.trim()) { onToast(current.responseType === 'choice' ? '보기 중 하나를 선택해 주세요.' : '답을 입력해 주세요.'); return; }
    if (lastQuestion) void submitPractice(); else goToQuestion(index + 1);
  }
  /** 마지막 문항에서 모든 답안을 제출·채점합니다. 정답과 해설은 이 응답으로만 받을 수 있어요. */
  async function submitPractice() {
    if (busy || !set) return;
    setBusy(true); setActionError(null);
    const elapsedSeconds = Math.max(1, Math.round((Date.now() - startedAt.current) / 1000));
    try {
      setSubmitted(await submitPracticeSet(set, questions.map((question, questionIndex) => ({ questionId: question.questionId, ...(question.choices?.length ? { choice: answers[questionIndex] ?? '' } : { text: answers[questionIndex] ?? '' }) })), elapsedSeconds));
    } catch (reason) { setActionError(reason instanceof Error ? reason : new Error('연습 결과를 저장하지 못했어요.')); }
    finally { setBusy(false); }
  }
  function finishPractice() {
    if (!review) return;
    onComplete(toSummary(weekLabel, questions, review, buildPracticeSummary('writing', review, set?.week ?? null), answers.filter((value) => value.trim()).length || review.results.length, set?.attemptId ?? 'mock-writing'));
  }
  if (review) return <PracticeReview subjectLabel="작문·독해" weekLabel={weekLabel} summary={review.summary} onFinish={finishPractice} items={questions.map((question, questionIndex) => {
    const result = review.results.find((item) => item.questionId === question.questionId);
    const reviewResult = buildReviewResult(question, result, review.corrections);
    return { number: questionIndex + 1, total, label: question.label, instruction: question.instruction, prompt: <WritingPrompt question={question} />, answer: <WritingAnswer question={question} value={result?.myAnswer ?? ''} review={reviewResult} />, result: reviewResult };
  })} />;
  return (
    <section className="writing-flow" aria-label="포르투갈어 작문·독해 연습">
      <div className="writing-flow__top"><span>{weekLabel} <i aria-hidden="true">/</i> 작문·독해</span><b aria-live="polite">{String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}</b></div>
      <div className="writing-flow__progress" role="progressbar" aria-label="작문·독해 연습 진행" aria-valuemin={0} aria-valuemax={total} aria-valuenow={index + 1}>{questions.map((question, step) => <span key={question.questionId} className={step <= index ? 'is-complete' : ''} />)}</div>
      <header className="writing-flow__heading" key={current.questionId}><h1>{current.label}</h1><p>{current.instruction}</p></header>
      <WritingPrompt question={current} />
      <WritingAnswer question={current} value={answer} busy={busy} onChange={setAnswer} />
      {actionError && <ApiErrorState error={actionError} onRetry={() => setActionError(null)} />}{busy && <ApiLoadingState label="결과를 저장하는 중…" />}
      <footer className="writing-flow__footer">{index === 0 ? <button type="button" className="writing-flow__button writing-flow__button--secondary" onClick={onBack}><BackIcon /> 연습 선택</button> : <button type="button" className="writing-flow__button writing-flow__button--secondary" onClick={() => goToQuestion(index - 1)}><BackIcon /> 이전 문항</button>}<button type="button" className="writing-flow__button writing-flow__button--primary" onClick={continuePractice}>{lastQuestion ? '제출하고 해설 보기' : '다음 문항'} <ArrowIcon /></button></footer>
    </section>
  );
}
function BackIcon() { return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8H4m3.5-3.5L4 8l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>; }
function ArrowIcon() { return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9m-3.5-3.5L12 8l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>; }
