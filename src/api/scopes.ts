import { getDemoState, updateDemoState, type LearningScope as StoredScope } from '../lib/demoStore';
import { createScopeExercises } from '../config/scopePreview';
import { DEMO_REFERENCE_DATE, DEMO_WEEK_DATES } from './mockDate';
import { ApiError, USE_MOCK, fail, fetchFile, fetchRequest, mockRequest } from './client';
import { ensureCourseMap, toRealCourseId, toSlotCourseId } from './courseIds';
import { resolveSectionId } from './profCourses';
import { FORMAT_LABELS, TEMPLATE_FORMATS } from './practiceSets';
import type { ExerciseType, LearningScope, Question, ScopeList, ScopeStatus } from './types';
const asApiScope = (scope: StoredScope): LearningScope => ({ scopeId: scope.scopeId, courseId: scope.courseId, sectionId: scope.sectionId, week: scope.week, materialId: scope.materialId, startPage: scope.startPage, endPage: scope.endPage, title: scope.title, exerciseType: scope.exerciseType, questions: scope.questions, status: scope.status, updatedAt: scope.updatedAt });
const requireScope = (scopeId: number) => { const scope = getDemoState().scopes.find((item) => item.scopeId === scopeId); if (!scope) fail(404, 'SCOPE_NOT_FOUND', '학습 범위를 찾을 수 없어요.'); return scope; };
/** A19 POST /prof/scopes — Bearer(교수만) */
function mockCreateScope(input: { courseId: number; sectionId: number; week: number; materialId: number; startPage: number; endPage: number; exerciseType: ExerciseType; questions: Question[]; title?: string }) { return mockRequest<{ scopeId: number; status: ScopeStatus }>('A19', () => {
  if (input.endPage - input.startPage > 9 || input.startPage < 1) fail(400, 'INVALID_PAGE_RANGE', '최대 10쪽까지 설정할 수 있어요.');
  if (getDemoState().scopes.some((scope) => scope.courseId === input.courseId && scope.sectionId === input.sectionId && scope.week === input.week)) fail(409, 'SCOPE_ALREADY_EXISTS', '이 주차에는 이미 학습 범위가 있어요.');
  const scopeId = Date.now();
  const range = `${input.startPage}–${input.endPage}`;
  const dates = DEMO_WEEK_DATES[input.week] ?? DEMO_WEEK_DATES[3];
  const scope: StoredScope = { scopeId, courseId: input.courseId, sectionId: input.sectionId, week: input.week, materialId: input.materialId, startPage: input.startPage, endPage: input.endPage, startDate: dates.startDate, endDate: dates.endDate, pdfPages: range, title: input.title ?? '', exerciseType: input.exerciseType, questions: input.questions, status: 'DRAFT', participants: null, accuracy: null, updatedAt: new Date().toISOString() };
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
  requireScope(scopeId);
  let updated!: StoredScope;
  updateDemoState((state) => ({ ...state, scopes: state.scopes.map((scope) => {
    if (scope.scopeId !== scopeId) return scope;
    updated = { ...scope, ...input, scopeId, pdfPages: input.startPage !== undefined || input.endPage !== undefined ? `${input.startPage ?? scope.startPage}–${input.endPage ?? scope.endPage}` : scope.pdfPages, updatedAt: new Date().toISOString() };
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
  const subject = input.courseId === 2 ? '포르투갈어 읽기와 쓰기' as const : input.courseId === 3 ? '포르투갈어 회화' as const : '포르투갈어 문법' as const;
  const exercises = createScopeExercises(subject, input.startPage, input.endPage);
  return { exerciseType: input.exerciseType, scopeTitle: input.courseId === 1 ? '부정관사와 명사의 성·수 일치' : input.courseId === 2 ? '학교 파티 일기 쓰기' : '집과 생활 공간 묘사', instruction: '문제를 읽고 답을 선택하거나 입력해 보세요.', questions: exercises.slice(0, input.count).map((item) => ({ format: 'MULTIPLE_CHOICE' as Question['format'], sentence: item.prompt, choices: item.options ?? null, answer: item.answer, sourcePage: item.page, explanation: item.explanation })) };
}, 'AI 연습 문제를 만들었어요.'); }

// ───────────────────────── 실제 서버 연동 ─────────────────────────
type ScopeDetailResponse = { scopeId: number; courseId: number; sectionId: number; week: number; startDate: string; endDate: string; materialId: number | null; startPage: number | null; endPage: number | null; title: string | null; exerciseType: ExerciseType | null; /** 명세에는 있지만 서버가 아직 안 줄 수 있어요. */ questions?: unknown; status: ScopeStatus; updatedAt: string };
type ScopeRow = { scopeId: number; week: number; startDate: string; endDate: string; pdfPages: string | null; title: string | null; exerciseType?: ExerciseType | null; status: ScopeStatus; participants: number | null; accuracy: number | null };
type ScopeListResponse = { studentCount: number; scopes: ScopeRow[] };
type ScopeBody = { materialId: number; startPage: number; endPage: number; title: string; exerciseType: ExerciseType; /** 명세(11.28): 문제를 통째로 보냅니다. 서버가 아직 안 받으면 무시돼요. */ questions?: ApiQuestion[] };
type ApiQuestion = { questionId?: number; format: string; sentence: string; choices?: string[]; answer: string; sourcePage?: number; explanation?: string };
export type GenerateExercisesInput = { courseId: number; materialId: number; startPage: number; endPage: number; exerciseType: ExerciseType; count: number; sectionId?: number; week?: number; title?: string; scopeId?: number };
export type GenerateExercisesResult = { exerciseType: ExerciseType; scopeTitle: string; /** 명세(11.28): 초안이 저장됐을 때만 */ lessonId?: string; scopeId?: number; instruction: string; questions: Array<Omit<Question, 'questionId'> & { questionId?: number }> };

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
const clampTitle = (body: ScopeBody): ScopeBody => ({ ...body, title: body.title.slice(0, 100) });
const putScope = (scopeId: number, body: ScopeBody) => fetchRequest<{ scopeId: number; updatedAt: string }>({ method: 'PUT', path: `/prof/scopes/${scopeId}`, body: clampTitle(body) });
/** 같은 주차에 내용 없는 DRAFT 자리가 이미 있으면(POST는 409) 그 자리를 채웁니다. */
const liveCreateScope = async (input: { courseId: number; sectionId: number; week: number; materialId: number; startPage: number; endPage: number; exerciseType: ExerciseType; title?: string; questions?: Question[] }) => {
  const sectionId = await resolveSectionId(input.courseId, input.sectionId);
  const body: ScopeBody = { materialId: input.materialId, startPage: input.startPage, endPage: input.endPage, title: input.title ?? '', exerciseType: input.exerciseType, ...(input.questions?.length ? { questions: toApiQuestions(undefined, input.questions) } : {}) };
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
  return { scopeId: detail.scopeId, courseId: toSlotCourseId(detail.courseId), sectionId: detail.sectionId, week: detail.week, materialId: detail.materialId ?? 0, startPage: detail.startPage ?? 1, endPage: detail.endPage ?? 1, title: detail.title ?? '', exerciseType: detail.exerciseType ?? 'GRAMMAR', questions, status: detail.status, updatedAt: detail.updatedAt };
};
const liveUpdateScope = async (scopeId: number, input: Partial<Omit<LearningScope, 'status'>>): Promise<LearningScope> => {
  // PUT은 5개 필드를 모두 받으므로 비어 있는 값은 서버의 현재 값으로 채웁니다. 문제 내용은 PUT 대상이 아니라 이 요청에 포함하지 않습니다.
  const current = input.materialId === undefined || input.startPage === undefined || input.endPage === undefined || input.title === undefined || input.exerciseType === undefined
    ? await fetchRequest<ScopeDetailResponse>({ method: 'GET', path: `/prof/scopes/${scopeId}` }) : null;
  const body: ScopeBody = { materialId: input.materialId ?? current!.materialId ?? 0, startPage: input.startPage ?? current!.startPage ?? 1, endPage: input.endPage ?? current!.endPage ?? 1, title: input.title ?? current!.title ?? '', exerciseType: input.exerciseType ?? current!.exerciseType ?? 'GRAMMAR' };
  const saved = await putScope(scopeId, input.questions ? { ...body, questions: toApiQuestions(scopeId, input.questions) } : body);
  return { ...(input as LearningScope), ...body, scopeId, questions: input.questions ?? [], updatedAt: saved.updatedAt };
};
const livePublishScope = async (scopeId: number) => {
  const data = await fetchRequest<{ lessonId?: string; scopeId: number; week?: number; label?: string; status: ScopeStatus }>({ method: 'POST', path: `/prof/scopes/${scopeId}/publish` });
  return { scopeId: data.scopeId ?? scopeId, status: data.status, lessonId: data.lessonId, label: data.label } as { scopeId: number; status: ScopeStatus; opensAt?: string; lessonId?: string; label?: string };
};
/** 서버는 "해당 주차의 PDF(80쪽 이하)"를 받으므로, 교재에서 선택한 쪽 범위만 잘라 보냅니다. */
async function slicePdf(source: Blob, startPage: number, endPage: number): Promise<Blob> {
  const { PDFDocument } = await import('pdf-lib');
  const document = await PDFDocument.load(await source.arrayBuffer(), { ignoreEncryption: true });
  const from = Math.max(1, startPage);
  const to = Math.min(document.getPageCount(), endPage);
  if (from > to) throw new ApiError(400, 'INVALID_PAGE_RANGE', '선택한 쪽 범위가 PDF 쪽수를 벗어났어요.');
  const output = await PDFDocument.create();
  (await output.copyPages(document, Array.from({ length: to - from + 1 }, (_, index) => from - 1 + index))).forEach((page) => output.addPage(page));
  return new Blob([await output.save() as BlobPart], { type: 'application/pdf' });
}
/** 범위를 임시 저장한 뒤 PDF를 올려 문제를 만들면 서버가 범위에 바로 저장합니다. */
async function liveGenerateExercises(input: GenerateExercisesInput) {
  if (!input.exerciseType) fail(400, 'INVALID_EXERCISE_TYPE', '출제 유형을 선택해 주세요.');
  const sectionId = await resolveSectionId(input.courseId, input.sectionId ?? 1);
  const courseId = await toRealCourseId(input.courseId);
  const title = (input.title?.trim() || '임시 저장').slice(0, 80);
  let scopeId = input.scopeId;
  if (!scopeId && input.week) {
    const existing = (await rawScopes(courseId, sectionId)).scopes.find((scope) => scope.week === input.week);
    const body: ScopeBody = { materialId: input.materialId, startPage: input.startPage, endPage: input.endPage, title, exerciseType: input.exerciseType };
    if (existing) {
      scopeId = existing.scopeId;
      if (existing.status === 'DRAFT') await putScope(scopeId, body);
    } else {
      scopeId = (await fetchRequest<{ scopeId: number }>({ method: 'POST', path: '/prof/scopes', body: { courseId, sectionId, week: input.week, ...body } })).scopeId;
    }
  }
  if (!scopeId) fail(400, 'INVALID_INPUT', '주차를 선택해 주세요.');
  const types = await fetchRequest<{ types: Array<{ type: ExerciseType; mode?: string; label: string }> }>({ method: 'GET', path: '/prof/exercise-types', query: { courseId } });
  const mode = types.types.find((item) => item.type === input.exerciseType)?.mode ?? ({ GRAMMAR: 'grammar', READING_WRITING: 'literacy', SPEAKING: 'conversation' } as const)[input.exerciseType];
  let file: Awaited<ReturnType<typeof fetchFile>>;
  try { file = await fetchFile({ method: 'GET', path: `/prof/materials/${input.materialId}/file` }); }
  // 서버는 PDF 파일이 없는 자료(시드 자료 등)를 404로 줘요. "정보를 찾을 수 없어요"만 보이면 원인을 알기 어려워서 안내를 바꿉니다.
  catch (error) { if (error instanceof ApiError && error.code === 404) fail(404, 'MATERIAL_FILE_MISSING', '이 강의자료는 서버에 PDF 파일이 없어서 문제를 만들 수 없어요. PDF를 새로 올려 주세요.'); throw error; }
  const body = new FormData();
  body.append('pdf', await slicePdf(file.blob, input.startPage, input.endPage), file.fileName ?? 'material.pdf');
  // label은 영역 이름이 아니라 "주차 이름"(최대 80자)입니다.
    // 명세(11.28): Gemini 호출 실패·API 키 없음은 503 AI_UNAVAILABLE 하나로 오고, 서버 문구가 그대로 전달됩니다.
  const draft = await fetchRequest<{ status?: string; summary_ko?: string; items?: unknown[]; lessonId?: string; scopeId?: number }>({ method: 'POST', path: '/prof/scopes/ai/exercises', query: { mode, label: title, scopeId }, body });
  if (draft.status === 'insufficient_source') fail(422, 'INSUFFICIENT_SOURCE', '선택한 쪽 범위에서 문제를 만들 자료가 부족해요. 범위를 넓히거나 다른 쪽을 골라 주세요.');
  return { exerciseType: input.exerciseType, scopeTitle: draft.summary_ko ?? title, lessonId: draft.lessonId, scopeId: draft.scopeId ?? scopeId, instruction: '문제를 읽고 답을 선택하거나 입력해 보세요.', questions: extractQuestions(draft).slice(0, input.count) };
}

/** A19 POST /prof/scopes — 범위를 임시 저장합니다(문제는 A24가 저장). */
export function createScope(input: Parameters<typeof mockCreateScope>[0]) { return USE_MOCK ? mockCreateScope(input) : liveCreateScope(input); }
/** A20 GET /prof/scopes?courseId=&sectionId= */
export function getScopes(courseId = 1, sectionId = 1) { return USE_MOCK ? mockGetScopes(courseId, sectionId) : liveGetScopes(courseId, sectionId); }
/** A21 PUT /prof/scopes/{scopeId} */
export function updateScope(scopeId: number, input: Partial<Omit<LearningScope, 'status'>>) { return USE_MOCK ? mockUpdateScope(scopeId, input) : liveUpdateScope(scopeId, input); }
/** A22 GET /prof/scopes/{scopeId} (+ 저장된 문제는 GET /prof/scopes/{scopeId}/ai/exercises) */
export function getScope(scopeId: number) { return USE_MOCK ? mockGetScope(scopeId) : liveGetScope(scopeId); }
/** A23 POST /prof/scopes/{scopeId}/publish — 응답: { lessonId, scopeId, week, label, status } */
export function publishScope(scopeId: number) { return USE_MOCK ? mockPublishScope(scopeId) : livePublishScope(scopeId); }
/** A24 POST /prof/scopes/ai/exercises */
export function generateExercises(input: GenerateExercisesInput): Promise<GenerateExercisesResult> { return USE_MOCK ? mockGenerateExercises(input) : liveGenerateExercises(input); }