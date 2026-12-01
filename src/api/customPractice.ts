import { CORRECTION_HISTORY } from '../config/learning';
import { mockRequest, fail } from './client';
import type { CustomAnswerResult, CustomPractice, CustomPracticeQuestion } from './types';
const key = (practiceId: number) => `hufs-echo.custom-practice.${practiceId}.v1`;
const progressKey = (practiceId: number) => `hufs-echo.custom-ui-progress.${practiceId}.v1`;
const courseTitleOf = (subject: string) => subject === 'grammar' ? '포르투갈어 문법' : subject === 'writing' ? '포르투갈어 읽기와 쓰기' : '포르투갈어 회화';
/**
 * B9 요청 body. 맞춤 연습은 아직 백엔드 개발 전이라 지금은 mock·실서버 모드 모두 목 데이터로 만들어요.
 * 서버가 생기면 이 body로 POST /student/custom-practice 를 호출합니다.
 */
// 프론트 제안: B9 body에 week 추가 요청
export const customPracticeBody = (courseId: number | null, size: number, week?: number | 'free' | null) => ({ ...(courseId != null ? { courseId } : {}), size, ...(week != null ? { week } : {}) });
/**
 * B9 POST /student/custom-practice — Bearer(학생만)
 * week를 주면 그 주차에 틀린 문제만으로 보기 선택형 문제를 만듭니다(mock). 주차는 저장해 두고 화면 제목·돌아가기에 씁니다.
 */
export function createCustomPractice(courseId: number | null = null, size = 5, week?: number | 'free' | null) { return mockRequest<CustomPractice>('B9', () => {
  void customPracticeBody(courseId, size, week);
  const id = Date.now();
  const source = CORRECTION_HISTORY.map((item, index) => ({ item, correctionId: index + 1 })).filter(({ item }) => { const itemWeek = Number(item.week.replace(/\D/g, '')) || null; return week == null ? true : week === 'free' ? itemWeek === null : itemWeek === week; });
  const questions: CustomPracticeQuestion[] = source.slice(0, Math.max(1, size)).map(({ item, correctionId }, index) => item.practice
    ? { questionId: index + 1, tag: item.tag, courseTitle: courseTitleOf(item.subject), repeatCount: item.repeat, instruction: item.practice.instruction, sentence: item.practice.sentence, choices: item.practice.choices, answer: item.practice.answer, explanation: item.practice.explanation, correctionId }
    : { questionId: index + 1, tag: item.tag, courseTitle: courseTitleOf(item.subject), repeatCount: item.repeat, instruction: '이전에 틀렸던 표현과 비슷한 새 문제예요. 알맞은 표현을 골라 보세요.', sentence: item.original, choices: [item.corrected, item.original], answer: item.corrected, explanation: item.explanation, correctionId });
  const data = { practiceId: id, week: week ?? null, questions, answers: {}, currentIndex: 0 };
  localStorage.setItem(key(id), JSON.stringify(data));
  return { practiceId: id, week: week ?? null, questions };
}); }
/** Read and resume a stored mock set by stable practiceId. This is local mock restoration, not an API_SPEC endpoint. */
function readCustomPractice(practiceId: number) { try { const saved = JSON.parse(localStorage.getItem(key(practiceId)) ?? 'null') as { practiceId: number; week?: number | 'free' | null; questions: CustomPracticeQuestion[] } | null; return saved?.practiceId === practiceId ? saved : null; } catch { return null; } }
const answerOf = (question: CustomPracticeQuestion) => question.answer ?? question.choices[0];
export function getCustomPractice(practiceId: number) { return mockRequest<CustomPractice | null>('B9', () => readCustomPractice(practiceId)); }
export type CustomPracticeProgress = { index: number; selected: string | null; checkedAnswers: Record<string, string>; finished: boolean };
export function getCustomPracticeProgress(practiceId: number): CustomPracticeProgress | null {
  try {
    const value = JSON.parse(localStorage.getItem(progressKey(practiceId)) ?? 'null') as Partial<CustomPracticeProgress> | null;
    if (!value) return null;
    return { index: Number(value.index) || 0, selected: value.selected ?? null, checkedAnswers: value.checkedAnswers ?? {}, finished: Boolean(value.finished) };
  } catch { return null; }
}
export function saveCustomPracticeProgress(practiceId: number, progress: CustomPracticeProgress) {
  localStorage.setItem(progressKey(practiceId), JSON.stringify(progress));
}
/** B10 POST /student/custom-practice/{practiceId}/questions/{questionId}/answers — Bearer(학생만) */
export function answerCustomPractice(practiceId: number, questionId: number, answer: string) { return mockRequest<CustomAnswerResult>('B10', () => {
  if (!answer.trim()) fail(400, 'INVALID_INPUT', '문장을 입력해 주세요.');
  const set = readCustomPractice(practiceId);
  if (!set) fail(404, 'PRACTICE_NOT_FOUND', '맞춤 연습을 찾을 수 없어요.');
  const question = set.questions.find((item) => item.questionId === questionId);
  if (!question) fail(404, 'QUESTION_NOT_FOUND', '문제를 찾을 수 없어요.');
  const correct = answer === answerOf(question);
  const answers = JSON.parse(localStorage.getItem(key(practiceId)) ?? '{}') as { answers?: Record<string, string>; currentIndex?: number };
  answers.answers = { ...answers.answers, [String(questionId)]: answer };
  answers.currentIndex = Math.max(answers.currentIndex ?? 0, questionId);
  localStorage.setItem(key(practiceId), JSON.stringify({ ...set, ...answers }));
  const isLast = questionId >= set.questions.length;
  const correctCount = Object.values(answers.answers).reduce((total, value, index) => total + Number(set.questions[index] ? value === answerOf(set.questions[index]) : false), 0);
  return { correct, correctAnswer: answerOf(question), isLast, result: isLast ? { correctCount, total: set.questions.length } : null, explanation: question.explanation };
}); }
