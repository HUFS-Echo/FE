import { useEffect, useRef, useState } from 'react';
import { buildPracticeSummary, getPracticeSet, submitPracticeSet } from '../../../api/practiceSets';
import type { PracticeSummary as ApiPracticeSummary, Question, SubmitResponse } from '../../../api/types';
import { ApiEmptyState, ApiErrorState, ApiLoadingState, useApi } from '../../../api/useApi';
import type { SubjectId, SummaryData } from './PracticeSummary';

type Props = { onBack: () => void; onComplete: (data: SummaryData) => void; onToast: (message: string) => void; setId?: number | string };
type GrammarQuestion = Question & { label: string; instruction: string; prompt: string; type: 'form' | 'fill' | 'correct' | 'choice' | 'rewrite' };
const DEFAULT_SET_ID = 1;
const GRAMMAR_TYPES: GrammarQuestion['type'][] = ['form', 'fill', 'correct', 'rewrite', 'choice'];
const REVIEW_EXPLANATIONS = ['eu와 함께 쓰는 ser의 현재형은 sou예요.', 'varanda는 여성 단수 명사예요.', '일시적인 상태를 나타낼 때는 estar를 써요.', 'cozinha는 여성 명사라 sujo가 suja로 바뀌어요.', 'escritório는 남성 단수 명사예요.'];
function questionType(question: Question, index: number): GrammarQuestion['type'] {
  if (question.choices?.length) return 'choice';
  const byFormat: Partial<Record<Question['format'], GrammarQuestion['type']>> = { FORM_WRITE: 'form', FILL_BLANK: 'fill', FIX_PART: 'correct', REWRITE: 'rewrite' };
  return byFormat[question.format] ?? GRAMMAR_TYPES[index] ?? 'fill';
}
function mapQuestion(question: Question, index: number): GrammarQuestion { return { ...question, label: question.typeLabel ?? `문항 ${index + 1}`, instruction: question.instruction ?? '알맞은 답을 입력하세요.', prompt: question.prompt ?? question.sentence, type: questionType(question, index) }; }
function fillGrammarSentence(prompt: string, answer: string, completeAnswer: string): string {
  if (/eu\s*\+\s*ser/i.test(prompt)) return `Eu ${answer.trim().replace(/[.!?]+$/, '')}.`;
  if (/_{2,}/.test(prompt)) return prompt.replace(/_{2,}/g, answer.trim() || '—');
  if (/\[[^\]]+\]/.test(prompt)) return prompt.replace(/\[[^\]]+\]/, answer.trim() || '—');
  if (answer.trim().split(/\s+/).length > 1 || /[.!?]$/.test(answer.trim())) return answer.trim();
  if (completeAnswer.trim().split(/\s+/).length > 1) return completeAnswer.replace(/([\p{L}]+)([.!?]?)$/u, `${answer.trim()}$2`);
  return answer.trim() || completeAnswer;
}
function toSummary(subject: SubjectId, title: string, message: string, weekLabel: string, questions: GrammarQuestion[], b6: SubmitResponse, b7: ApiPracticeSummary): SummaryData {
  // 서버가 이번 제출의 교정 목록을 주면 그대로 쓰고(오답만 저장됨), 목 데이터에는 없어서 아래 방식으로 문장을 만듭니다.
  const corrections = b6.corrections ? b6.corrections.map(({ original, corrected }) => ({ original, corrected })) : b6.results.filter((result) => !result.correct && !result.unassessed).map((result) => {
    const question = questions.find((item) => item.questionId === result.questionId);
    const prompt = question?.prompt ?? question?.sentence ?? '';
    const completeAnswer = question?.answer ?? result.answer;
    return { original: fillGrammarSentence(prompt, result.myAnswer, completeAnswer), corrected: fillGrammarSentence(prompt, result.answer, completeAnswer) };
  });
  return { subject, title: b7.title || title, message: b7.message || message, weekLabel, stats: b7.stats.map((stat) => ({ label: stat.label, value: String(stat.value), suffix: stat.suffix })), corrections, responseData: { results: b6.results, completion: b7 } };
}

export function ReadingPractice({ onBack, onComplete, onToast, setId = DEFAULT_SET_ID }: Props) {
  const { data: set, loading, error, retry } = useApi(() => getPracticeSet(setId, 'grammar'), [setId]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState<SubmitResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<Error | null>(null);
  const startedAt = useRef(Date.now());
  const questions = (set?.questions ?? []).map(mapQuestion);
  useEffect(() => { const refresh = () => retry(); window.addEventListener('hufs-demo-change', refresh); return () => window.removeEventListener('hufs-demo-change', refresh); }, [retry]);
  if (loading) return <ApiLoadingState label="문법 연습을 불러오는 중…" />;
  if (error) return <ApiErrorState error={error} onRetry={() => window.dispatchEvent(new Event('hufs-demo-change'))} />;
  if (!questions.length) return <ApiEmptyState message="아직 연습 문항이 없어요." />;
  const weekLabel = set?.week != null ? `${set.week}주차` : '자유 연습';
  const review = submitted ?? set?.submitted ?? null;
  /** 서버 채점 결과가 있으면 그 정답·해설을, 목 데이터에서는 기존 해설을 보여 줍니다. */
  const reviewOf = (question: GrammarQuestion, questionIndex: number) => { const result = review?.results.find((item) => item.questionId === question.questionId); return { answer: result?.answer || question.answer, explanation: set?.attemptId ? result?.explanation ?? '' : (REVIEW_EXPLANATIONS[questionIndex] ?? question.explanation) }; };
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
    onComplete(toSummary('grammar', 'Muito bem!', `문법 ${questions.length}문제를 모두 풀었어요. 오늘의 결과를 확인해 보세요.`, weekLabel, questions, review, buildPracticeSummary('grammar', review, set?.week ?? null)));
  }
  const answerFieldLabel = current.type === 'rewrite' ? '문장을 다시 써 보세요' : '답을 입력하세요';
  const inputPlaceholder = current.type === 'form' ? 'ser의 현재형을 입력하세요' : current.type === 'correct' ? '고친 동사를 입력하세요' : current.type === 'rewrite' ? 'A cozinha está ...' : '부정관사를 입력하세요';
  if (review) return (
    <section className="grammar-review" aria-labelledby="grammar-review-title">
      <div className="grammar-review__eyebrow">{weekLabel} <i aria-hidden="true">/</i> 문법</div><h1 id="grammar-review-title">정답과 예시 답안</h1><p className="grammar-review__intro">내 답변과 비교해 보세요.</p>
      <ol className="grammar-review__list">{questions.map((question, questionIndex) => <li className="grammar-review__card" key={question.questionId}><span className="grammar-review__label">{String(questionIndex + 1).padStart(2, '0')} {question.label}</span><div className="grammar-review__answer"><strong>{reviewOf(question, questionIndex).answer}</strong><p>{reviewOf(question, questionIndex).explanation}</p></div></li>)}</ol>
      <button type="button" className="grammar-review__exit" onClick={finishPractice}>종료하기 <ArrowIcon /></button>
    </section>
  );
  return (
    <section className="grammar-practice" aria-label="포르투갈어 문법 연습">
      <div className="grammar-practice__top"><span>{weekLabel} <i aria-hidden="true">/</i> 문법</span><b aria-live="polite">{String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}</b></div>
      <div className="grammar-progress" role="progressbar" aria-label="문법 연습 진행" aria-valuemin={0} aria-valuemax={total} aria-valuenow={index + 1}>{questions.map((question, step) => <span key={question.questionId} className={step < index ? 'is-complete' : step === index ? 'is-current' : ''} />)}</div>
      <header className="grammar-practice__heading" key={current.questionId}><span className="grammar-practice__step">{String(index + 1).padStart(2, '0')} <i>/</i> {String(total).padStart(2, '0')}</span><h1>{current.label}</h1><p>{current.instruction}</p></header>
      {index < 3 ? <article className="grammar-prompt grammar-prompt--boo"><div className="grammar-prompt__owl" aria-hidden="true"><img src="/owls/boo-writing.png" alt="" draggable={false} /></div><img className="grammar-prompt__bubble" src="/grammar-assets/green-speech-bubble.svg" alt="" aria-hidden="true" /><div className="grammar-prompt__copy"><span>Boo <i aria-hidden="true">·</i> 제시문</span><p>{current.prompt}</p></div></article> : <article className="grammar-prompt grammar-prompt--plain"><span>제시 문장</span><p>{current.prompt}</p></article>}
      {current.choices?.length ? <fieldset className="grammar-answer grammar-answer--choices" disabled={busy}><legend>응답 선택</legend><div className="grammar-choice-list">{current.choices.map((option, optionIndex) => { const selected = answer === option; return <button key={option} type="button" className={`grammar-choice${selected ? ' is-selected' : ''}`} aria-pressed={selected} onClick={() => setAnswer(option)}><span className="grammar-choice__radio" aria-hidden="true">{selected ? '✓' : String.fromCharCode(65 + optionIndex)}</span><span>{option}</span></button>; })}</div></fieldset> : <div className="grammar-answer"><label htmlFor="grammar-answer-input">{current.type === 'form' || current.type === 'correct' ? '내 답변' : answerFieldLabel}</label><div className="grammar-answer__field"><input id="grammar-answer-input" value={answer} onChange={(event) => setAnswer(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); continuePractice(); } }} placeholder={inputPlaceholder} disabled={busy} autoComplete="off" autoCapitalize={current.type === 'rewrite' ? 'sentences' : 'none'} spellCheck={false} />{current.type === 'form' && <span className="grammar-answer__suffix">eu +</span>}</div></div>}
      {actionError && <ApiErrorState error={actionError} onRetry={() => setActionError(null)} />}{busy && <ApiLoadingState label="결과를 저장하는 중…" />}
      <footer className="grammar-practice__footer">{index > 0 ? <button type="button" className="grammar-button grammar-button--secondary" onClick={() => goToQuestion(index - 1)} disabled={busy}><BackIcon /> 이전 문항</button> : <button type="button" className="grammar-button grammar-button--secondary" onClick={onBack} disabled={busy}><BackIcon /> 연습 선택</button>}<button type="button" className="grammar-button grammar-button--primary" onClick={continuePractice} disabled={busy}>{isLast ? '제출하고 해설 보기' : '다음 문항'} <ArrowIcon /></button></footer>
    </section>
  );
}
function BackIcon() { return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8H4m3.5-3.5L4 8l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>; }
function ArrowIcon() { return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9m-3.5-3.5L12 8l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>; }
