import { useEffect, useRef, useState } from 'react';
import { buildPracticeSummary, getPracticeSet, practiceWeekLabel, submitPracticeSet } from '../../../api/practiceSets';
import { PracticeLoading, PracticeOpenError } from './PracticeOpenState';
import type { PracticeSummary as ApiPracticeSummary, Question, SubmitResponse } from '../../../api/types';
import { ApiEmptyState, ApiErrorState, ApiLoadingState, useApi } from '../../../api/useApi';
import type { SubjectId, SummaryData } from './PracticeSummary';
import { ChoiceTag, NoAnswer, PracticeReview, buildReviewResult, collectWrongLines, type ReviewResult } from './PracticeReview';

type Props = { onBack: () => void; onComplete: (data: SummaryData) => void; onToast: (message: string) => void; setId?: number | string; /** 주차 목록 "복습하기"로 연 주차 복습 문제 */ reviewOpen?: { week?: number } | null };
type GrammarQuestion = Question & { label: string; instruction: string; prompt: string; type: 'form' | 'fill' | 'correct' | 'choice' | 'rewrite' };
const DEFAULT_SET_ID = 1;
const GRAMMAR_TYPES: GrammarQuestion['type'][] = ['form', 'fill', 'correct', 'rewrite', 'choice'];
function questionType(question: Question, index: number): GrammarQuestion['type'] {
  if (question.choices?.length) return 'choice';
  const byFormat: Partial<Record<Question['format'], GrammarQuestion['type']>> = { FORM_WRITE: 'form', FILL_BLANK: 'fill', FIX_PART: 'correct', REWRITE: 'rewrite' };
  return byFormat[question.format] ?? GRAMMAR_TYPES[index] ?? 'fill';
}
export function mapGrammarQuestion(question: Question, index: number): GrammarQuestion { return mapQuestion(question, index); }
function mapQuestion(question: Question, index: number): GrammarQuestion { return { ...question, label: question.typeLabel ?? `문항 ${index + 1}`, instruction: question.instruction ?? '알맞은 답을 입력하세요.', prompt: question.prompt ?? question.sentence, type: questionType(question, index) }; }
function fillGrammarSentence(prompt: string, answer: string, completeAnswer: string): string {
  if (/eu\s*\+\s*ser/i.test(prompt)) return `Eu ${answer.trim().replace(/[.!?]+$/, '')}.`;
  if (/_{2,}/.test(prompt)) return prompt.replace(/_{2,}/g, answer.trim() || '—');
  if (/\[[^\]]+\]/.test(prompt)) return prompt.replace(/\[[^\]]+\]/, answer.trim() || '—');
  if (answer.trim().split(/\s+/).length > 1 || /[.!?]$/.test(answer.trim())) return answer.trim();
  if (completeAnswer.trim().split(/\s+/).length > 1) return completeAnswer.replace(/([\p{L}]+)([.!?]?)$/u, `${answer.trim()}$2`);
  return answer.trim() || completeAnswer;
}
function toSummary(subject: SubjectId, title: string, message: string, weekLabel: string, questions: GrammarQuestion[], b6: SubmitResponse, b7: ApiPracticeSummary, attemptId: string): SummaryData {
  // "오늘 틀린 문제": 서버 교정 목록을 그대로 쓰고, 교정이 없는 틀린 문항은 문장을 완성해 덧붙입니다(목 데이터는 교정이 일부만 있어요).
  const corrections = collectWrongLines(questions, b6, (result) => {
    const question = questions.find((item) => item.questionId === result.questionId);
    const prompt = question?.prompt ?? question?.sentence ?? '';
    const completeAnswer = question?.answer ?? result.answer;
    return { original: fillGrammarSentence(prompt, result.myAnswer, completeAnswer), corrected: fillGrammarSentence(prompt, result.answer, completeAnswer) };
  });
  return { subject, title: b7.title || title, message: b7.message || message, weekLabel, stats: b7.stats.map((stat) => ({ label: stat.label, value: String(stat.value), suffix: stat.suffix })), corrections, responseData: { results: b6.results, completion: b7 }, attemptId };
}

/** 제시문: 풀 때와 해설 볼 때 같은 모양을 씁니다. */
export function GrammarPrompt({ question, index }: { question: GrammarQuestion; index: number }) {
  return index < 3
    ? <article className="grammar-prompt grammar-prompt--boo"><div className="grammar-prompt__owl" aria-hidden="true"><img src="/owls/boo-writing.png" alt="" draggable={false} /></div><img className="grammar-prompt__bubble" src="/grammar-assets/green-speech-bubble.svg" alt="" aria-hidden="true" /><div className="grammar-prompt__copy"><span>Boo <i aria-hidden="true">·</i> 제시문</span><p>{question.prompt}</p></div></article>
    : <article className="grammar-prompt grammar-prompt--plain"><span>제시 문장</span><p>{question.prompt}</p></article>;
}

type AnswerProps = { question: GrammarQuestion; value: string; busy?: boolean; onChange?: (value: string) => void; onEnter?: () => void; review?: ReviewResult };
/** 답안 영역. review가 있으면 같은 모양을 읽기 전용으로 보여 주고 정답·내 답을 표시합니다. */
export function GrammarAnswer({ question, value, busy = false, onChange, onEnter, review }: AnswerProps) {
  if (question.choices?.length) {
    if (review) return <fieldset className="grammar-answer grammar-answer--choices practice-review__readonly"><legend>응답 선택</legend><div className="grammar-choice-list">{question.choices.map((option, optionIndex) => {
      const selected = value === option; const isAnswer = option === review.correctAnswer; const wrongPick = selected && !isAnswer;
      return <div key={option} className={`grammar-choice${selected ? ' is-selected' : ''}${isAnswer ? ' practice-review__choice is-correct' : wrongPick ? ' practice-review__choice is-wrong' : ''}`}><span className="grammar-choice__radio" aria-hidden="true">{selected ? '✓' : String.fromCharCode(65 + optionIndex)}</span><span>{option}</span>{isAnswer && <ChoiceTag kind="correct" />}{wrongPick && <ChoiceTag kind="mine" />}</div>;
    })}</div>{!value && <NoAnswer />}</fieldset>;
    return <fieldset className="grammar-answer grammar-answer--choices" disabled={busy}><legend>응답 선택</legend><div className="grammar-choice-list">{question.choices.map((option, optionIndex) => { const selected = value === option; return <button key={option} type="button" className={`grammar-choice${selected ? ' is-selected' : ''}`} aria-pressed={selected} onClick={() => onChange?.(option)}><span className="grammar-choice__radio" aria-hidden="true">{selected ? '✓' : String.fromCharCode(65 + optionIndex)}</span><span>{option}</span></button>; })}</div></fieldset>;
  }
  const answerFieldLabel = question.type === 'rewrite' ? '문장을 다시 써 보세요' : '답을 입력하세요';
  const inputPlaceholder = question.type === 'form' ? 'ser의 현재형을 입력하세요' : question.type === 'correct' ? '고친 동사를 입력하세요' : question.type === 'rewrite' ? 'A cozinha está ...' : '부정관사를 입력하세요';
  const label = review ? '내 답변' : question.type === 'form' || question.type === 'correct' ? '내 답변' : answerFieldLabel;
  if (review) return <div className="grammar-answer practice-review__readonly"><span className="practice-review__answer-label">{label}</span>{value.trim() ? <div className="grammar-answer__field"><input value={value} readOnly aria-label={label} className="practice-review__readonly-input" />{question.type === 'form' && <span className="grammar-answer__suffix">eu +</span>}</div> : <NoAnswer />}</div>;
  return <div className="grammar-answer"><label htmlFor="grammar-answer-input">{label}</label><div className="grammar-answer__field"><input id="grammar-answer-input" value={value} onChange={(event) => onChange?.(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); onEnter?.(); } }} placeholder={inputPlaceholder} disabled={busy} autoComplete="off" autoCapitalize={question.type === 'rewrite' ? 'sentences' : 'none'} spellCheck={false} />{question.type === 'form' && <span className="grammar-answer__suffix">eu +</span>}</div></div>;
}

export function ReadingPractice({ onBack, onComplete, onToast, setId = DEFAULT_SET_ID, reviewOpen = null }: Props) {
  // "복습하기"로 열면 주차 복습 문제(POST /api/lessons/{lessonId}/review), 아니면 주차·자유 연습 문제를 엽니다.
  const { data: set, loading, error, retry } = useApi(() => getPracticeSet(setId, 'grammar', reviewOpen ? { review: true, week: reviewOpen.week } : {}), [setId, Boolean(reviewOpen), reviewOpen?.week]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState<SubmitResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<Error | null>(null);
  const startedAt = useRef(Date.now());
  const questions = (set?.questions ?? []).map(mapQuestion);
  useEffect(() => { const refresh = () => retry(); window.addEventListener('hufs-demo-change', refresh); return () => window.removeEventListener('hufs-demo-change', refresh); }, [retry]);
  if (loading) return <PracticeLoading subjectLabel="문법" review={Boolean(reviewOpen)} />;
  if (error) return <PracticeOpenError error={error} onRetry={retry} onBack={onBack} />;
  if (!questions.length) return <ApiEmptyState message="아직 연습 문항이 없어요." />;
  const weekLabel = practiceWeekLabel(set);
  const review = submitted ?? set?.submitted ?? null;
  const total = questions.length;
  const current = questions[Math.min(index, total - 1)];
  const answer = answers[index] ?? '';
  const isLast = index === total - 1;
  function setAnswer(value: string) { setAnswers((previous) => questions.map((_, answerIndex) => answerIndex === index ? value : previous[answerIndex] ?? '')); }
  function goToQuestion(nextIndex: number) { setIndex(Math.max(0, Math.min(total - 1, nextIndex))); setActionError(null); }
  function continuePractice() {
    if (!answer.trim()) { onToast(current.choices?.length ? '보기 중 하나를 선택해 주세요.' : '답을 입력해 주세요.'); return; }
    setActionError(null);
    if (isLast) void submitPractice(); else goToQuestion(index + 1);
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
    onComplete(toSummary('grammar', 'Muito bem!', `문법 ${questions.length}문제를 모두 풀었어요. 오늘의 결과를 확인해 보세요.`, weekLabel, questions, review, buildPracticeSummary('grammar', review, set?.week ?? null), set?.attemptId ?? 'mock-grammar'));
  }
  if (review) return <PracticeReview subjectLabel="문법" weekLabel={weekLabel} summary={review.summary} onFinish={finishPractice} items={questions.map((question, questionIndex) => {
    const result = review.results.find((item) => item.questionId === question.questionId);
    const reviewResult = buildReviewResult(question, result, review.corrections);
    return { number: questionIndex + 1, total, label: question.label, instruction: question.instruction, prompt: <GrammarPrompt question={question} index={questionIndex} />, answer: <GrammarAnswer question={question} value={result?.myAnswer ?? ''} review={reviewResult} />, result: reviewResult };
  })} />;
  return (
    <section className="grammar-practice" aria-label="포르투갈어 문법 연습">
      <div className="grammar-practice__top"><span>{weekLabel} <i aria-hidden="true">/</i> 문법</span><b aria-live="polite">{String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}</b></div>
      <div className="grammar-progress" role="progressbar" aria-label="문법 연습 진행" aria-valuemin={0} aria-valuemax={total} aria-valuenow={index + 1}>{questions.map((question, step) => <span key={question.questionId} className={step < index ? 'is-complete' : step === index ? 'is-current' : ''} />)}</div>
      <header className="grammar-practice__heading" key={current.questionId}><span className="grammar-practice__step">{String(index + 1).padStart(2, '0')} <i>/</i> {String(total).padStart(2, '0')}</span><h1>{current.label}</h1><p>{current.instruction}</p></header>
      <GrammarPrompt question={current} index={index} />
      <GrammarAnswer question={current} value={answer} busy={busy} onChange={setAnswer} onEnter={continuePractice} />
      {actionError && <ApiErrorState error={actionError} onRetry={() => setActionError(null)} />}{busy && <ApiLoadingState label="결과를 저장하는 중…" />}
      <footer className="grammar-practice__footer">{index > 0 ? <button type="button" className="grammar-button grammar-button--secondary" onClick={() => goToQuestion(index - 1)} disabled={busy}><BackIcon /> 이전 문항</button> : <button type="button" className="grammar-button grammar-button--secondary" onClick={onBack} disabled={busy}><BackIcon /> 연습 선택</button>}<button type="button" className="grammar-button grammar-button--primary" onClick={continuePractice} disabled={busy}>{isLast ? '제출하고 해설 보기' : '다음 문항'} <ArrowIcon /></button></footer>
    </section>
  );
}
function BackIcon() { return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8H4m3.5-3.5L4 8l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>; }
function ArrowIcon() { return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9m-3.5-3.5L12 8l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>; }
