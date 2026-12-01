import type { ReactNode } from 'react';
import type { Question, SubmitResponse } from '../../../api/types';

/**
 * 연습하기 "정답과 해설" 화면(문법 · 작문·독해 · 회화 공통).
 * 문제마다 풀 때와 같은 제시문·답안 모양(prompt, answer)을 받아 세로로 이어 보여 주고,
 * 그 아래에 피드백 카드와 해설을 붙입니다. 맨 아래 "닫기 →"는 학습 완료 화면으로 갑니다.
 */
export type ReviewStatus = 'correct' | 'wrong' | 'partial' | 'unassessed' | 'skipped';
export type DiffToken = { text: string; changed: boolean };
export type ReviewResult = {
  status: ReviewStatus;
  myAnswer: string;
  correctAnswer: string;
  explanation: string;
  /** 칩 옆 한 줄 요약. 없으면 상태별 기본 문구를 씁니다. */
  feedback?: string;
  diff?: { mine: DiffToken[]; correct: DiffToken[] };
};
export type ReviewItem = {
  number: number;
  total: number;
  label: string;
  instruction: string;
  prompt: ReactNode;
  answer: ReactNode;
  result: ReviewResult;
};
type Props = {
  subjectLabel: string;
  weekLabel: string;
  items: ReviewItem[];
  summary: { correctCount: number; total: number };
  onFinish: () => void;
};

type Result = SubmitResponse['results'][number];
type Correction = NonNullable<SubmitResponse['corrections']>[number];

const STATUS_LABEL: Record<ReviewStatus, string> = { correct: '정답', wrong: '오답', partial: '부분 교정', unassessed: 'AI 확인 중', skipped: '답 안 함' };
const STATUS_SUMMARY: Record<ReviewStatus, string> = {
  correct: '잘했어요! 정답이에요.',
  wrong: '정답과 비교해 보세요.',
  partial: '정답과 비교해 보세요.',
  unassessed: 'AI가 답안을 확인하고 있어요. 예시 답안과 비교해 보세요.',
  skipped: '답하지 않은 문제예요. 정답을 확인해 보세요.',
};

const pad = (value: number) => String(value).padStart(2, '0');
const normalizeWord = (word: string) => word.toLocaleLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

/** 공백 기준 단어 비교(LCS). 서로 다른 단어에 changed 표시를 붙입니다. */
export function diffWords(mine: string, correct: string): { mine: DiffToken[]; correct: DiffToken[] } {
  const a = mine.trim() ? mine.trim().split(/\s+/) : [];
  const b = correct.trim() ? correct.trim().split(/\s+/) : [];
  const table = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) for (let j = b.length - 1; j >= 0; j -= 1) table[i][j] = normalizeWord(a[i]) === normalizeWord(b[j]) ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  const keepA = new Set<number>(); const keepB = new Set<number>();
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (normalizeWord(a[i]) === normalizeWord(b[j])) { keepA.add(i); keepB.add(j); i += 1; j += 1; }
    else if (table[i + 1][j] >= table[i][j + 1]) i += 1; else j += 1;
  }
  return { mine: a.map((text, index) => ({ text, changed: !keepA.has(index) })), correct: b.map((text, index) => ({ text, changed: !keepB.has(index) })) };
}

/**
 * 채점 결과 한 건을 피드백 카드 데이터로 바꿉니다.
 * - 서술형에서 서버 교정(corrections)이 있고 correct: false면 "부분 교정"
 * - 답이 비어 있으면 "답 안 함"(녹음 문항은 answered로 따로 알려 줘요)
 * - 비교 줄은 서버 교정의 original/corrected를 우선 쓰고, 없으면 내 답과 정답을 비교합니다.
 */
export function buildReviewResult(question: Pick<Question, 'itemId' | 'choices' | 'answer' | 'explanation'>, result: Result | undefined, corrections: Correction[] | undefined, options: { answered?: boolean } = {}): ReviewResult {
  const myAnswer = result?.myAnswer ?? '';
  const correctAnswer = result?.answer || question.answer || '';
  const explanation = result?.explanation || question.explanation || '';
  const correction = question.itemId ? corrections?.find((item) => item.itemId === question.itemId) : undefined;
  const isChoice = Boolean(question.choices?.length);
  const answered = options.answered ?? Boolean(myAnswer.trim());
  const status: ReviewStatus = !result ? 'unassessed'
    : !answered ? 'skipped'
    : result.unassessed ? 'unassessed'
    : result.correct ? 'correct'
    : correction && !isChoice ? 'partial'
    : 'wrong';
  const diff = status === 'wrong' || status === 'partial'
    ? correction ? diffWords(correction.original, correction.corrected) : diffWords(myAnswer, correctAnswer)
    : undefined;
  return { status, myAnswer: correction && status === 'partial' ? correction.original : myAnswer, correctAnswer: correction && status === 'partial' ? correction.corrected : correctAnswer, explanation, ...(result?.feedback ? { feedback: result.feedback } : {}), ...(diff ? { diff } : {}) };
}

/**
 * 학습 완료 화면 "오늘 틀린 문제" 목록.
 * 서버 교정(corrections)이 있으면 그대로 쓰고, 교정이 없는 틀린 문항(객관식 등)은 내 답 → 정답으로 덧붙입니다.
 * 답하지 않은 문항은 뺍니다.
 */
export function collectWrongLines(questions: Array<Pick<Question, 'questionId' | 'itemId'>>, b6: SubmitResponse, toLine: (result: Result) => { original: string; corrected: string }) {
  const lines = (b6.corrections ?? []).map(({ original, corrected }) => ({ original, corrected }));
  const covered = new Set((b6.corrections ?? []).map((item) => item.itemId));
  for (const result of b6.results) {
    if (result.correct || result.unassessed || !result.myAnswer.trim()) continue;
    const itemId = questions.find((question) => question.questionId === result.questionId)?.itemId;
    if (itemId && covered.has(itemId)) continue;
    lines.push(toLine(result));
  }
  return lines;
}

/** 객관식 보기 옆의 정답 · 내 답 표시 */
export function ChoiceTag({ kind }: { kind: 'correct' | 'mine' }) {
  return <span className={`practice-review__choice-tag is-${kind}`}>{kind === 'correct' ? '정답' : '내 답'}</span>;
}
/** 답을 안 한 문항 */
export function NoAnswer() {
  return <p className="practice-review__no-answer">답하지 않았어요</p>;
}

function Tokens({ tokens, tone }: { tokens: DiffToken[]; tone: 'mine' | 'correct' }) {
  return <>{tokens.map((token, index) => <span key={index}>{index > 0 ? ' ' : ''}{token.changed ? <mark className={`practice-review__mark is-${tone}`}>{token.text}</mark> : token.text}</span>)}</>;
}

function FeedbackCard({ result }: { result: ReviewResult }) {
  const showCompare = result.status === 'wrong' || result.status === 'partial';
  return <div className={`practice-review__feedback is-${result.status}`}>
    <div className="practice-review__feedback-head"><span className={`practice-review__chip is-${result.status}`}>{STATUS_LABEL[result.status]}</span><p>{result.feedback ?? STATUS_SUMMARY[result.status]}</p></div>
    {showCompare ? <dl className="practice-review__compare">
      <div className="practice-review__compare-row is-mine"><dt>내 답</dt><dd lang="pt">{result.diff ? <Tokens tokens={result.diff.mine} tone="mine" /> : result.myAnswer || '—'}</dd></div>
      <div className="practice-review__compare-row is-correct"><dt>정답</dt><dd lang="pt">{result.diff ? <Tokens tokens={result.diff.correct} tone="correct" /> : result.correctAnswer || '—'}</dd></div>
    </dl> : result.correctAnswer ? <dl className="practice-review__compare">
      <div className="practice-review__compare-row is-correct"><dt>정답</dt><dd lang="pt">{result.correctAnswer}</dd></div>
    </dl> : null}
  </div>;
}

export function PracticeReview({ subjectLabel, weekLabel, items, summary, onFinish }: Props) {
  const scrollTop = () => document.getElementById('practice-review-top')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return <section className="practice-review" aria-labelledby="practice-review-title">
    <header className="practice-review__head" id="practice-review-top">
      <div className="practice-review__eyebrow">{weekLabel} <i aria-hidden="true">/</i> {subjectLabel}</div>
      <h1 id="practice-review-title">정답과 해설</h1>
      <p className="practice-review__intro">내 답안과 정답을 문제별로 비교해 보세요. 틀린 부분은 빨간색으로 표시돼요.</p>
      <div className="practice-review__summary" role="status">{summary.total}문제 중 {summary.correctCount}문제 정답</div>
    </header>

    {items.map((item) => <section className="practice-review__item" id={`review-q${item.number}`} key={item.number} aria-labelledby={`review-q${item.number}-title`}>
      <header className="practice-review__item-head">
        <span className="practice-review__step">{pad(item.number)} <i aria-hidden="true">/</i> {pad(item.total)}</span>
        <h2 id={`review-q${item.number}-title`}>{item.label}</h2>
        <p>{item.instruction}</p>
      </header>
      <div className="practice-review__prompt">{item.prompt}</div>
      <div className="practice-review__answer">{item.answer}</div>
      <FeedbackCard result={item.result} />
      {item.result.explanation && <div className="practice-review__explain"><span>해설</span><p>{item.result.explanation}</p></div>}
    </section>)}

    <footer className="practice-review__footer">
      <button type="button" className="practice-review__top" onClick={scrollTop}>↑ 맨 위로</button>
      <div className="practice-review__footer-end"><span>{summary.total}문제를 모두 확인했어요</span><button type="button" className="practice-review__close" onClick={onFinish}>닫기 <span aria-hidden="true">→</span></button></div>
    </footer>
  </section>;
}
