import { getDemoState, updateDemoState, type LearningScope as StoredScope } from '../lib/demoStore';
import { MOCK_SCOPE_EXERCISES } from '../config/scopeEditMocks';
import { DEMO_REFERENCE_DATE, DEMO_WEEK_DATES } from './mockDate';
import { ApiError, fail, fetchRequest, mockRequest, isMockActive } from './client';
import { ensureCourseMap, toRealCourseId, toSlotCourseId } from './courseIds';
import { resolveSectionId } from './profCourses';
import { FORMAT_LABELS, TEMPLATE_FORMATS } from './practiceSets';
import type { ExerciseType, LearningScope, Question, ScopeList, ScopeStatus } from './types';
const asApiScope = (scope: StoredScope): LearningScope => ({ scopeId: scope.scopeId, courseId: scope.courseId, sectionId: scope.sectionId, week: scope.week, materialId: scope.materialId, startPage: scope.startPage, endPage: scope.endPage, title: scope.title, exerciseType: scope.exerciseType, questions: scope.questions, status: scope.status, updatedAt: scope.updatedAt, startDate: scope.startDate, endDate: scope.endDate });
/** 게시 기간 검사: "YYYY-MM-DD" 형식, 종료일 ≥ 시작일(서버도 같은 규칙으로 400 INVALID_INPUT). */
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export function scopePeriodError(startDate?: string | null, endDate?: string | null): string {
  if ((startDate && !DATE_PATTERN.test(startDate)) || (endDate && !DATE_PATTERN.test(endDate))) return '날짜 형식을 확인해 주세요.';
  if (startDate && endDate && endDate < startDate) return '게시 종료일은 시작일보다 빠를 수 없어요.';
  return '';
}
const assertPeriod = (startDate?: string | null, endDate?: string | null) => { const error = scopePeriodError(startDate, endDate); if (error) fail(400, 'INVALID_INPUT', error); };
/** "YYYY-MM-DD"에 days일을 더합니다(시작일만 보내면 서버는 종료일을 시작일 + 6일로 정해요). */
export function addDays(date: string, days: number) {
  const [year, month, day] = date.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return next.toISOString().slice(0, 10);
}
/** 목 전용: 게시된 범위의 상태를 날짜로 다시 계산합니다(실서버도 날짜로 계산). */
const statusForPeriod = (startDate: string, endDate: string): ScopeStatus => endDate < DEMO_REFERENCE_DATE ? 'DONE' : startDate <= DEMO_REFERENCE_DATE ? 'IN_PROGRESS' : 'SCHEDULED';
const PUBLISHED_STATUSES: ScopeStatus[] = ['SCHEDULED', 'IN_PROGRESS', 'DONE'];
const requireScope = (scopeId: number) => { const scope = getDemoState().scopes.find((item) => item.scopeId === scopeId); if (!scope) fail(404, 'SCOPE_NOT_FOUND', '학습 범위를 찾을 수 없어요.'); return scope; };
/** A19 POST /prof/scopes — Bearer(교수만) */
export type CreateScopeInput = { courseId: number; sectionId: number; week: number; materialId: number; startPage: number; endPage: number; exerciseType: ExerciseType; questions: Question[]; title?: string; /** 게시 기간(선택). 둘 다 빼면 서버가 다른 주차에서 이어 자동 계산, 시작일만 보내면 종료일 = 시작일 + 6일 */ startDate?: string; endDate?: string };
function mockCreateScope(input: CreateScopeInput) { return mockRequest<{ scopeId: number; status: ScopeStatus }>('A19', () => {
  if (!input.materialId) fail(400, 'INVALID_PAGE_RANGE', '강의자료를 먼저 골라 주세요.');
  assertPeriod(input.startDate, input.endDate);
  const rangeError = pageRangeError(input.startPage, input.endPage);
  if (rangeError) fail(400, 'INVALID_PAGE_RANGE', rangeError);
  if (getDemoState().scopes.some((scope) => scope.courseId === input.courseId && scope.sectionId === input.sectionId && scope.week === input.week)) fail(409, 'SCOPE_ALREADY_EXISTS', '이 주차에는 이미 학습 범위가 있어요.');
  const scopeId = Date.now();
  const range = `${input.startPage}–${input.endPage}`;
  const weekDates = DEMO_WEEK_DATES[input.week] ?? DEMO_WEEK_DATES[3];
  const dates = input.startDate ? { startDate: input.startDate, endDate: input.endDate ?? addDays(input.startDate, 6) } : weekDates;
  const scope: StoredScope = { scopeId, courseId: input.courseId, sectionId: input.sectionId, week: input.week, materialId: input.materialId, startPage: input.startPage, endPage: input.endPage, startDate: dates.startDate, endDate: dates.endDate, pdfPages: range, title: input.title ?? '', exerciseType: input.exerciseType, questions: input.questions, status: 'DRAFT', participants: null, accuracy: null, updatedAt: new Date().toISOString(), ...(input.startDate ? { periodEdited: true } : {}) };
  updateDemoState((state) => ({ ...state, scopes: [...state.scopes, scope] }));
  return { scopeId, status: 'DRAFT' as const };
}, '학습 범위를 만들었어요.'); }
/** A20 GET /prof/scopes?courseId=&sectionId= — Bearer(교수만) */
function mockGetScopes(courseId = 1, sectionId = 1) { return mockRequest<ScopeList>('A20', () => {
  const scopes = getDemoState().scopes.filter((scope) => scope.sectionId === sectionId && (courseId === 0 || scope.courseId === courseId));
  const publishedScopes = scopes.filter((scope) => scope.status === 'DONE' || scope.status === 'IN_PROGRESS');
  const participation = publishedScopes.map((scope) => scope.participants).filter((value): value is number => value != null);
  return { summary: { published: publishedScopes.length, scheduledOrDraft: scopes.filter((scope) => scope.status === 'SCHEDULED' || scope.status === 'DRAFT').length, avgParticipation: participation.length ? Math.round(participation.reduce((sum, value) => sum + value, 0) / participation.length) : 0 }, studentCount: sectionId === 1 ? 48 : 0, scopes: scopes.map((scope) => ({ scopeId: scope.scopeId, week: scope.week, startDate: scope.startDate, endDate: scope.endDate, pdfPages: scope.pdfPages, title: scope.title, status: scope.status, participants: ['DRAFT', 'SCHEDULED', 'LOCKED'].includes(scope.status) ? null : scope.participants, accuracy: ['DRAFT', 'SCHEDULED', 'LOCKED'].includes(scope.status) ? null : scope.accuracy })) };
}); }
/** A21 PUT /prof/scopes/{scopeId} — Bearer(교수만) */
function mockUpdateScope(scopeId: number, input: Partial<Omit<LearningScope, 'status'>>) { return mockRequest<LearningScope>('A21', () => {
  const current = requireScope(scopeId);
  const startDate = input.startDate ?? current.startDate;
  const endDate = input.endDate ?? current.endDate;
  assertPeriod(startDate, endDate);
  const periodGiven = Boolean(input.startDate || input.endDate);
  let updated!: StoredScope;
  updateDemoState((state) => ({ ...state, scopes: state.scopes.map((scope) => {
    if (scope.scopeId !== scopeId) return scope;
    // 게시된 범위(예약·진행 중·종료)는 기간만 바뀌고 나머지 입력은 무시합니다(서버와 같은 동작, 200). 상태는 날짜로 다시 계산해요.
    if (PUBLISHED_STATUSES.includes(scope.status)) {
      updated = { ...scope, startDate, endDate, status: statusForPeriod(startDate, endDate), updatedAt: new Date().toISOString(), ...(periodGiven ? { periodEdited: true } : {}) };
      return updated;
    }
    updated = { ...scope, ...input, scopeId, startDate, endDate, ...(periodGiven ? { periodEdited: true } : {}), pdfPages: input.startPage !== undefined || input.endPage !== undefined ? `${input.startPage ?? scope.startPage}–${input.endPage ?? scope.endPage}` : scope.pdfPages, updatedAt: new Date().toISOString() };
    return updated;
  }) }));
  return asApiScope(updated);
}, '학습 범위를 수정했어요.'); }
/** A22 GET /prof/scopes/{scopeId} — Bearer(교수만) */
function mockGetScope(scopeId: number) { return mockRequest<LearningScope>('A22', () => asApiScope(requireScope(scopeId))); }
/** A23 POST /prof/scopes/{scopeId}/publish — Bearer(교수만) */
function mockPublishScope(scopeId: number) { return mockRequest<{ scopeId: number; status: ScopeStatus; opensAt?: string }>('A23', () => {
  const target = requireScope(scopeId);
  if (!target.title || target.questions.length < 1) fail(400, 'SCOPE_INCOMPLETE', '주제와 연습 문제를 한 개 이상 넣어 주세요.');
  // The mock uses its fixed demo clock; real API servers decide against the actual server date.
  const status: ScopeStatus = target.startDate <= DEMO_REFERENCE_DATE ? 'IN_PROGRESS' : 'SCHEDULED';
  const opensAt = status === 'SCHEDULED' ? target.startDate : undefined;
  updateDemoState((state) => ({ ...state, scopes: state.scopes.map((scope) => scope.scopeId === scopeId ? { ...scope, status, participants: status === 'SCHEDULED' ? null : scope.participants ?? 0, accuracy: status === 'SCHEDULED' ? null : scope.accuracy ?? 0, updatedAt: new Date().toISOString() } : scope) }));
  return { scopeId, status, ...(opensAt ? { opensAt } : {}) };
}, '학습 범위를 게시했어요.'); }
/** A24 POST /prof/scopes/ai/exercises — Bearer(교수만) */
function mockGenerateExercises(input: { courseId: number; materialId: number; startPage: number; endPage: number; exerciseType: ExerciseType; count: number }) { return mockRequest('A24', () => {
  if (!input.exerciseType) fail(400, 'INVALID_EXERCISE_TYPE', '출제 유형을 선택해 주세요.');
  if (!input.materialId) fail(400, 'INVALID_INPUT', '학습 범위에 강의자료를 먼저 설정해 주세요.');
  const rangeError = pageRangeError(input.startPage, input.endPage);
  if (rangeError) fail(400, 'INVALID_PAGE_RANGE', rangeError);
  // 목: 피그마 문항 수정 팝업 11종 예시(문법 5 · 작문·독해 3 · 회화 3)를 과목별로 돌려줍니다.
  const seeds = MOCK_SCOPE_EXERCISES[input.exerciseType] ?? MOCK_SCOPE_EXERCISES.GRAMMAR;
  return { exerciseType: input.exerciseType, scopeTitle: input.courseId === 1 ? '부정관사와 명사의 성·수 일치' : input.courseId === 2 ? '학교 파티 일기 쓰기' : '집과 생활 공간 묘사', summary: `${input.startPage}–${input.endPage}쪽에서 ${input.count}문항을 만들었어요.`, instruction: '문제를 읽고 답을 선택하거나 입력해 보세요.', questions: seeds.slice(0, Math.max(1, input.count)).map((seed) => ({ ...seed })) };
}, 'AI 연습 문제를 만들었어요.'); }

// ───────────────────────── 실제 서버 연동 ─────────────────────────
type ScopeDetailResponse = { scopeId: number; courseId: number; sectionId: number; week: number; startDate: string; endDate: string; materialId: number | null; startPage: number | null; endPage: number | null; title: string | null; exerciseType: ExerciseType | null; /** 명세에는 있지만 서버가 아직 안 줄 수 있어요. */ questions?: unknown; status: ScopeStatus; updatedAt: string };
type ScopeRow = { scopeId: number; week: number; startDate: string; endDate: string; pdfPages: string | null; title: string | null; exerciseType?: ExerciseType | null; status: ScopeStatus; participants: number | null; accuracy: number | null };
type ScopeListResponse = { studentCount: number; scopes: ScopeRow[] };
type ScopeBody = { materialId: number; startPage: number; endPage: number; title: string; exerciseType: ExerciseType; /** 게시 기간(선택, YYYY-MM-DD). 빼면 POST는 자동 계산, PUT은 기존 기간 유지 */ startDate?: string; endDate?: string; /** 명세(11.28): 문제를 통째로 보냅니다. 서버가 아직 안 받으면 무시돼요. */ questions?: ApiQuestion[] };
type ApiQuestion = { questionId?: number; format: string; sentence: string; choices?: string[]; answer: string; sourcePage?: number; explanation?: string };
export type GenerateExercisesInput = { courseId: number; materialId: number; startPage: number; endPage: number; exerciseType: ExerciseType; count: number; sectionId?: number; week?: number; title?: string; scopeId?: number };
export type GenerateExercisesResult = { exerciseType: ExerciseType; scopeTitle: string; /** 서버의 summary_ko — 출제 근거 설명이지 주차 제목이 아닙니다. */ summary?: string; /** 명세(11.28): 초안이 저장됐을 때만 */ lessonId?: string; scopeId?: number; instruction: string; questions: Array<Omit<Question, 'questionId'> & { questionId?: number }> };
type AiDraftResponse = { status?: string; mode?: string; summary_ko?: string; items?: unknown[]; lessonId?: string; scopeId?: number; missing_templates?: Array<{ template_id?: string; variant?: string }> };

/** 출제는 평균 20~50초, AI 재시도까지 가면 2분 가까이 걸립니다. */
export const AI_EXERCISE_TIMEOUT_MS = 150_000;
/** 주차의 exerciseType ↔ 출제 요청의 mode. 어긋나면 서버가 400을 줍니다. */
export const EXERCISE_MODES: Record<ExerciseType, string> = { GRAMMAR: 'grammar', READING_WRITING: 'literacy', SPEAKING: 'conversation' };
/** 쪽 범위 위반 종류. 화면에서 언어별 문구로 바꿔 쓰려고 코드로 돌려줍니다. */
export type PageRangeIssue = 'BELOW_MIN' | 'REVERSED' | 'OVER_PAGE_COUNT' | null;
/** 서버에 보내기 전에 같은 규칙으로 먼저 걸러 줍니다(1 ≤ start ≤ end ≤ pageCount, 쪽 수 제한 없음). */
export function pageRangeIssue(startPage: number, endPage: number, pageCount = 0): PageRangeIssue {
  if (!Number.isFinite(startPage) || !Number.isFinite(endPage) || startPage < 1) return 'BELOW_MIN';
  if (startPage > endPage) return 'REVERSED';
  if (pageCount > 0 && endPage > pageCount) return 'OVER_PAGE_COUNT';
  return null;
}
const RANGE_MESSAGES: Record<Exclude<PageRangeIssue, null>, string> = {
  BELOW_MIN: '쪽 번호는 1쪽부터 선택할 수 있어요.',
  REVERSED: '시작 쪽은 끝 쪽보다 클 수 없어요.',
  OVER_PAGE_COUNT: '강의자료의 쪽 범위를 다시 확인해 주세요.',
};
export function pageRangeError(startPage: number, endPage: number, pageCount = 0): string {
  const issue = pageRangeIssue(startPage, endPage, pageCount);
  return issue ? RANGE_MESSAGES[issue] : '';
}
const assertPageRange = (startPage: number, endPage: number) => { const error = pageRangeError(startPage, endPage); if (error) fail(400, 'INVALID_PAGE_RANGE', error); };

const textOf = (value: unknown): string => typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';
type DraftItem = { template_id?: string; student_view?: Record<string, unknown>; grading?: Record<string, unknown> };
/** AI 출제 초안(items[]: template_id, student_view, grading)을 화면용 Question으로 바꿉니다. */
export function extractQuestions(payload: unknown): Question[] {
  const items = (payload as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return [];
  return (items as DraftItem[]).map((item, index) => {
    const view = item.student_view ?? {};
    const grading = item.grading ?? {};
    const options = Array.isArray(view.options) ? view.options as Array<{ id?: string; text?: string }> : [];
    const accepted = Array.isArray(grading.accepted_answers) ? grading.accepted_answers as unknown[] : [];
    const correctOption = options.find((option) => option.id === grading.correct_option_id)?.text;
    const format = TEMPLATE_FORMATS[item.template_id ?? ''] ?? 'MULTIPLE_CHOICE';
    return {
      questionId: index + 1,
      format,
      typeLabel: FORMAT_LABELS[format],
      sentence: textOf(view.target_text_pt) || textOf(view.passage_pt) || textOf(view.context_ko) || textOf(view.instruction_ko) || textOf(view.character_line_ko),
      instruction: textOf(view.instruction_ko) || undefined,
      answer: textOf(accepted[0]) || textOf(correctOption) || textOf(grading.sample_answer_pt) || textOf(grading.sample_answer_ko),
      choices: options.length ? options.map((option) => textOf(option.text)) : null,
      explanation: textOf(grading.feedback_ko),
    };
  });
}

/** 범위가 비어 있는 DRAFT(서버가 주차마다 미리 만들어 두는 자리)인지 */
const isEmptyScope = (scope: { title: string | null; pdfPages: string | null }) => scope.title == null && scope.pdfPages == null;
const rawScopes = async (courseId: number, sectionId: number) => (await fetchRequest<ScopeListResponse>({ method: 'GET', path: '/prof/scopes', query: { courseId, sectionId } }));
const liveGetScopes = async (courseId: number, sectionNumber: number): Promise<ScopeList> => {
  const data = await rawScopes(await toRealCourseId(courseId), await resolveSectionId(courseId, sectionNumber));
  // 내용이 없는 자리 DRAFT는 목록에서 뺍니다(목 데이터에서도 범위가 없는 주차는 목록에 없어요).
  const scopes = (data.scopes ?? []).filter((scope) => !isEmptyScope(scope)).map((scope) => ({ ...scope, title: scope.title ?? '', pdfPages: scope.pdfPages ?? '', exerciseType: scope.exerciseType ?? undefined }));
  const published = scopes.filter((scope) => scope.status === 'DONE' || scope.status === 'IN_PROGRESS');
  const participation = published.map((scope) => scope.participants).filter((value): value is number => value != null);
  return { summary: { published: published.length, scheduledOrDraft: scopes.filter((scope) => scope.status === 'SCHEDULED' || scope.status === 'DRAFT').length, avgParticipation: participation.length ? Math.round(participation.reduce((sum, value) => sum + value, 0) / participation.length) : 0 }, studentCount: data.studentCount ?? 0, scopes: scopes as ScopeList['scopes'] };
};
/** 서버는 제목을 100자까지 받아요(넘으면 400 INVALID_INPUT). */
/** 서버가 내려준 문항 id(범위별). 새 문항은 questionId 없이 보내야 해서, 화면의 임시 번호와 구분하려고 기억해 둡니다. */
const serverQuestionIds = new Map<number, Set<number>>();
const toApiQuestions = (scopeId: number | undefined, questions: Question[]): ApiQuestion[] => {
  const known = scopeId === undefined ? undefined : serverQuestionIds.get(scopeId);
  return questions.map((question) => ({
    ...(known?.has(question.questionId) ? { questionId: question.questionId } : {}),
    format: question.format,
    sentence: question.sentence,
    ...(question.choices?.length ? { choices: question.choices } : {}),
    answer: question.answer,
    ...(question.sourcePage ? { sourcePage: question.sourcePage } : {}),
    ...(question.explanation ? { explanation: question.explanation } : {}),
  }));
};
/** 보낼 날짜만 담습니다(없으면 키를 빼서 서버 기본 동작을 따릅니다). */
const periodBody = (input: { startDate?: string; endDate?: string }) => ({ ...(input.startDate ? { startDate: input.startDate } : {}), ...(input.endDate ? { endDate: input.endDate } : {}) });
const clampTitle = (body: ScopeBody): ScopeBody => ({ ...body, title: body.title.slice(0, 100) });
const putScope = (scopeId: number, body: ScopeBody) => fetchRequest<{ scopeId: number; updatedAt: string }>({ method: 'PUT', path: `/prof/scopes/${scopeId}`, body: clampTitle(body) });
/** 같은 주차에 내용 없는 DRAFT 자리가 이미 있으면(POST는 409) 그 자리를 채웁니다. */
const liveCreateScope = async (input: Omit<CreateScopeInput, 'questions'> & { questions?: Question[] }) => {
  assertPeriod(input.startDate, input.endDate);
  const sectionId = await resolveSectionId(input.courseId, input.sectionId);
  const body: ScopeBody = { materialId: input.materialId, startPage: input.startPage, endPage: input.endPage, title: input.title ?? '', exerciseType: input.exerciseType, ...periodBody(input), ...(input.questions?.length ? { questions: toApiQuestions(undefined, input.questions) } : {}) };
  const courseId = await toRealCourseId(input.courseId);
  const slot = (await rawScopes(courseId, sectionId)).scopes.find((scope) => scope.week === input.week);
  if (slot) { await putScope(slot.scopeId, body); return { scopeId: slot.scopeId, status: slot.status }; }
  return fetchRequest<{ scopeId: number; status: ScopeStatus }>({ method: 'POST', path: '/prof/scopes', body: { courseId, sectionId, week: input.week, ...clampTitle(body) } });
};
const liveGetExercises = async (scopeId: number): Promise<Question[]> => {
  try { return extractQuestions(await fetchRequest<unknown>({ method: 'GET', path: `/prof/scopes/${scopeId}/ai/exercises` })); }
  catch (error) { if (error instanceof ApiError && (error.code === 404 || error.code === 400)) return []; throw error; }
};
/** 명세의 문항 형식(questionId, format, sentence, choices, answer, sourcePage, explanation)을 화면용 Question으로 맞춥니다. */
const normalizeQuestions = (list: unknown[]): Question[] => list.map((raw, index) => {
  const item = (raw ?? {}) as Record<string, unknown>;
  const page = Number(item.sourcePage);
  return {
    questionId: Number(item.questionId) || index + 1,
    format: (textOf(item.format) || 'MULTIPLE_CHOICE') as Question['format'],
    typeLabel: FORMAT_LABELS[(textOf(item.format) || 'MULTIPLE_CHOICE') as Question['format']],
    sentence: textOf(item.sentence),
    answer: textOf(item.answer),
    choices: Array.isArray(item.choices) && item.choices.length ? item.choices.map((choice) => textOf(choice)) : null,
    explanation: textOf(item.explanation),
    ...(Number.isFinite(page) && page > 0 ? { sourcePage: page } : {}),
  };
});
const liveGetScope = async (scopeId: number): Promise<LearningScope> => {
  const detail = await fetchRequest<ScopeDetailResponse>({ method: 'GET', path: `/prof/scopes/${scopeId}` });
  await ensureCourseMap();
  // 명세(2026.11.28)는 상세 응답에 questions를 같이 내려주지만 서버는 아직 안 줘요. 있으면 그대로 쓰고, 없으면 예전처럼 AI 출제 초안 조회로 가져옵니다.
  const questions = Array.isArray(detail.questions) ? normalizeQuestions(detail.questions) : await liveGetExercises(scopeId);
  if (Array.isArray(detail.questions)) serverQuestionIds.set(scopeId, new Set(questions.map((question) => question.questionId)));
  return { scopeId: detail.scopeId, courseId: toSlotCourseId(detail.courseId), sectionId: detail.sectionId, week: detail.week, materialId: detail.materialId ?? 0, startPage: detail.startPage ?? 1, endPage: detail.endPage ?? 1, title: detail.title ?? '', exerciseType: detail.exerciseType ?? 'GRAMMAR', questions, status: detail.status, updatedAt: detail.updatedAt, startDate: detail.startDate, endDate: detail.endDate };
};
const liveUpdateScope = async (scopeId: number, input: Partial<Omit<LearningScope, 'status'>>): Promise<LearningScope> => {
  assertPeriod(input.startDate, input.endDate);
  // PUT은 5개 필드를 모두 받으므로 비어 있는 값은 서버의 현재 값으로 채웁니다. 문제 내용은 PUT 대상이 아니라 이 요청에 포함하지 않습니다.
  const current = input.materialId === undefined || input.startPage === undefined || input.endPage === undefined || input.title === undefined || input.exerciseType === undefined
    ? await fetchRequest<ScopeDetailResponse>({ method: 'GET', path: `/prof/scopes/${scopeId}` }) : null;
  const body: ScopeBody = { materialId: input.materialId ?? current!.materialId ?? 0, startPage: input.startPage ?? current!.startPage ?? 1, endPage: input.endPage ?? current!.endPage ?? 1, title: input.title ?? current!.title ?? '', exerciseType: input.exerciseType ?? current!.exerciseType ?? 'GRAMMAR' };
  // 기간은 보낸 것만 바뀌고, 빼면 서버가 기존 기간을 유지해요. 게시된 범위는 기간만 반영되고 나머지는 서버가 무시합니다(200).
  const withPeriod: ScopeBody = { ...body, ...periodBody(input) };
  const saved = await putScope(scopeId, input.questions ? { ...withPeriod, questions: toApiQuestions(scopeId, input.questions) } : withPeriod);
  return { ...(input as LearningScope), ...body, scopeId, questions: input.questions ?? [], updatedAt: saved.updatedAt };
};
const livePublishScope = async (scopeId: number) => {
  const data = await fetchRequest<{ lessonId?: string; scopeId: number; week?: number; label?: string; status: ScopeStatus }>({ method: 'POST', path: `/prof/scopes/${scopeId}/publish` });
  return { scopeId: data.scopeId ?? scopeId, status: data.status, lessonId: data.lessonId, label: data.label } as { scopeId: number; status: ScopeStatus; opensAt?: string; lessonId?: string; label?: string };
};
/**
 * 출제는 PDF를 보내지 않습니다(2026.12 변경). 교재는 보관함에 한 번만 올리고,
 * 주차에 materialId·쪽 범위를 저장해 두면 서버가 그 쪽만 읽어서 문제를 만듭니다.
 */
async function liveGenerateExercises(input: GenerateExercisesInput) {
  if (!input.exerciseType) fail(400, 'INVALID_EXERCISE_TYPE', '출제 유형을 선택해 주세요.');
  if (!input.materialId) fail(400, 'INVALID_INPUT', '학습 범위에 강의자료를 먼저 설정해 주세요.');
  assertPageRange(input.startPage, input.endPage);
  const sectionId = await resolveSectionId(input.courseId, input.sectionId ?? 1);
  const courseId = await toRealCourseId(input.courseId);
  const title = (input.title?.trim() || '임시 저장').slice(0, 80);
  // 서버는 주차에 저장된 자료·쪽 범위를 읽으므로, 출제 전에 폼의 값을 PUT으로 모두 반영합니다(PUT은 전체 교체).
  const body: ScopeBody = { materialId: input.materialId, startPage: input.startPage, endPage: input.endPage, title, exerciseType: input.exerciseType };
  let scopeId = input.scopeId;
  if (scopeId) {
    await putScope(scopeId, body);
  } else if (input.week) {
    const existing = (await rawScopes(courseId, sectionId)).scopes.find((scope) => scope.week === input.week);
    if (existing) {
      scopeId = existing.scopeId;
      if (existing.status === 'DRAFT') await putScope(scopeId, body);
    } else {
      scopeId = (await fetchRequest<{ scopeId: number }>({ method: 'POST', path: '/prof/scopes', body: { courseId, sectionId, week: input.week, ...body } })).scopeId;
    }
  }
  if (!scopeId) fail(400, 'INVALID_INPUT', '학습 범위를 먼저 임시 저장해 주세요.');
  const types = await fetchRequest<{ types: Array<{ type: ExerciseType; mode?: string; label: string }> }>({ method: 'GET', path: '/prof/exercise-types', query: { courseId } });
  // mode는 주차의 exerciseType과 맞아야 해요(어긋나면 서버가 400).
  const mode = types.types.find((item) => item.type === input.exerciseType)?.mode ?? EXERCISE_MODES[input.exerciseType];
  // label은 영역 이름이 아니라 "주차 이름"(최대 80자)입니다.
  // 평균 20~50초, AI 재시도까지 가면 최대 2분이라 타임아웃을 150초로 둡니다.
  const draft = await fetchRequest<AiDraftResponse>({
    method: 'POST',
    path: '/prof/scopes/ai/exercises',
    body: new URLSearchParams({ mode, label: title, scopeId: String(scopeId) }),
    timeoutMs: AI_EXERCISE_TIMEOUT_MS,
  });
  // HTTP 200이어도 자료가 부족하면 출제되지 않고 저장도 안 됩니다. status로 분기해야 해요.
  if (draft.status === 'insufficient_source') {
    const reason = draft.summary_ko?.trim();
    fail(422, 'INSUFFICIENT_SOURCE', `${reason ? `${reason} ` : ''}쪽 범위를 넓혀 보세요.`);
  }
  // scopeTitle은 교수가 정한 주차 제목이에요. summary_ko는 출제 근거 설명이라 따로 돌려줍니다.
  return { exerciseType: input.exerciseType, scopeTitle: title, summary: draft.summary_ko, lessonId: draft.lessonId, scopeId: draft.scopeId ?? scopeId, instruction: '문제를 읽고 답을 선택하거나 입력해 보세요.', questions: extractQuestions(draft).slice(0, input.count) };
}

/** A19 POST /prof/scopes — 범위를 임시 저장합니다(문제는 A24가 저장). */
export function createScope(input: CreateScopeInput) { return isMockActive() ? mockCreateScope(input) : liveCreateScope(input); }
/** A20 GET /prof/scopes?courseId=&sectionId= */
export function getScopes(courseId = 1, sectionId = 1) { return isMockActive() ? mockGetScopes(courseId, sectionId) : liveGetScopes(courseId, sectionId); }
/** A21 PUT /prof/scopes/{scopeId} */
export function updateScope(scopeId: number, input: Partial<Omit<LearningScope, 'status'>>) { return isMockActive() ? mockUpdateScope(scopeId, input) : liveUpdateScope(scopeId, input); }
/** A22 GET /prof/scopes/{scopeId} (+ 저장된 문제는 GET /prof/scopes/{scopeId}/ai/exercises) */
export function getScope(scopeId: number) { return isMockActive() ? mockGetScope(scopeId) : liveGetScope(scopeId); }
/** A23 POST /prof/scopes/{scopeId}/publish — 응답: { lessonId, scopeId, week, label, status } */
export function publishScope(scopeId: number) { return isMockActive() ? mockPublishScope(scopeId) : livePublishScope(scopeId); }
/** A24 POST /prof/scopes/ai/exercises */
export function generateExercises(input: GenerateExercisesInput): Promise<GenerateExercisesResult> { return isMockActive() ? mockGenerateExercises(input) : liveGenerateExercises(input); }