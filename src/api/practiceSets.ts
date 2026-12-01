import { ApiError, USE_MOCK, fetchFile, fetchRequest, mockRequest } from './client';
import { READING_QUESTIONS, WEEK, type SubjectId } from '../config/learning';
import { WRITING_READING_QUESTIONS } from '../config/writingReadingPractice';
import { SPEAKING_PRACTICE_QUESTIONS } from '../config/speakingPractice';
import { toRealCourseId } from './courseIds';
import { getCourseHome, getCourseIdFromLegacySubject, getCourseWeeks } from './studentCourses';
import type { PracticeSet, PracticeSummary, Question, QuestionFormat, SubmitResponse } from './types';

/** 풀이 화면이 제출할 답안 한 개. 서버 문항 종류(text/choice/audio)에 맞는 값만 사용합니다. */
export type PracticeAnswer = { questionId: number; text?: string; choice?: string; audio?: Blob };

// ───────────────────────── 서버 응답 형식 ─────────────────────────
type PracticeItem = {
  id: string; templateId?: string; answerType?: 'text' | 'choice' | 'audio';
  instruction?: string; target?: string; passage?: string; context?: string; utterance?: string; requiredContent?: string;
  options?: Array<{ id: string; text: string }>; audioUrl?: string; characterLine?: string; characterVoice?: boolean;
};
type AttemptResultRow = {
  itemId: string; status?: string; correct: boolean | null; codes?: string[];
  /** 입력한 답(텍스트·객관식 보기 문장) / 녹음을 글로 바꾼 것 */
  answerText?: string | null; transcript?: string | null; feedback?: string | null; reason?: string | null;
  modelAnswer?: string | null; explanation?: string | null; correctionId?: number | null;
};
type AttemptResult = {
  correct: number; incorrect: number; unassessed: number; total: number; elapsedSeconds: number;
  results: AttemptResultRow[];
  corrections?: Array<{ correctionId: number; itemId: string; tag: string; original: string; corrected: string; explanation: string }>;
};type AttemptPayload = { attemptId: string; session: { id: string; mode: string; purpose?: string; title: string; timeSeconds?: number; items: PracticeItem[] }; result?: AttemptResult | null };

const MAX_AUDIO_BYTES = 3 * 1024 * 1024;
const MAX_TEXT_LENGTH = 2000;
const FREE_MODE: Record<SubjectId, string> = { grammar: 'grammar', writing: 'literacy', speaking: 'conversation' };
export const FORMAT_LABELS: Partial<Record<QuestionFormat, string>> = { FORM_WRITE: '형태 쓰기', FILL_BLANK: '빈칸 채우기', FIX_PART: '틀린 부분 고치기', REWRITE: '문장 바꾸기', MULTIPLE_CHOICE: '객관식', FIND_INFO: '핵심 정보 찾기', FIND_PURPOSE: '글의 목적 파악', WRITE_REQUIRED: '필수 정보를 담아 쓰기', REPLY: '읽고 답장 쓰기', LISTEN: '듣고 이해하기', REPLY_LINE: '응답 한 줄 쓰기', SPEAK: '직접 말하기', READ_ALOUD: '소리 내어 읽기' };

/** 백엔드(`echo/templates/*.json`)의 templateId → 화면용 문항 형식 */
export const TEMPLATE_FORMATS: Record<string, QuestionFormat> = {
  gram_write_form: 'FORM_WRITE', gram_fill_blank: 'FILL_BLANK', gram_fix_target: 'FIX_PART', gram_rewrite: 'REWRITE',
  lit_find_detail: 'FIND_INFO', lit_identify_purpose: 'FIND_PURPOSE', lit_write_required_details: 'WRITE_REQUIRED', lit_read_and_reply: 'REPLY',
  conv_listen_intent: 'LISTEN', conv_type_reply: 'REPLY_LINE', conv_speak_reply: 'SPEAK', conv_read_target_sound: 'READ_ALOUD',
};
/** templateId에서 화면용 문항 형식을 정합니다. 모르는 id는 단어로 추정합니다. */
function formatFromTemplate(templateId: string | undefined, answerType: PracticeItem['answerType'], subject: SubjectId): QuestionFormat {
  const id = (templateId ?? '').toLowerCase();
  if (TEMPLATE_FORMATS[id]) return TEMPLATE_FORMATS[id];
  const has = (...words: string[]) => words.some((word) => id.includes(word));
  if (has('fill', 'blank')) return 'FILL_BLANK';
  if (has('fix', 'correct')) return 'FIX_PART';
  if (has('rewrite')) return 'REWRITE';
  if (has('form')) return 'FORM_WRITE';
  if (has('find_info', 'info')) return 'FIND_INFO';
  if (has('purpose')) return 'FIND_PURPOSE';
  if (has('required')) return 'WRITE_REQUIRED';
  if (has('reply_line')) return 'REPLY_LINE';
  if (has('reply')) return 'REPLY';
  if (has('listen')) return 'LISTEN';
  if (has('aloud')) return 'READ_ALOUD';
  if (has('speak')) return 'SPEAK';
  if (answerType === 'choice' || has('choice', 'mc')) return 'MULTIPLE_CHOICE';
  return subject === 'writing' ? 'REPLY' : subject === 'speaking' ? 'REPLY_LINE' : 'FILL_BLANK';
}

function toQuestion(item: PracticeItem, index: number, subject: SubjectId, lessonId?: string, attemptId?: string): Question {
  const answerType = item.answerType === 'choice' ? 'CHOICE' as const : item.answerType === 'audio' ? 'AUDIO' as const : 'TEXT' as const;
  const format = formatFromTemplate(item.templateId, item.answerType, subject);
  // 직접 입력 문항에 선택지가 함께 와도(예: 빈칸 힌트) 화면은 입력창을 보여 주므로 선택 문항에서만 선택지를 씁니다.
  const options = answerType === 'CHOICE' ? item.options ?? [] : [];
  const instruction = [item.instruction, item.requiredContent ? `꼭 담아야 할 내용: ${item.requiredContent}` : ''].filter(Boolean).join(' ') || undefined;
  let prompt = '';
  let promptType: Question['promptType'] = null;
  if (subject === 'speaking') {
    if (item.audioUrl) { promptType = 'audio'; prompt = item.utterance ?? item.target ?? item.characterLine ?? ''; }
    else if (item.characterLine || item.utterance) { promptType = 'boo'; prompt = item.characterLine ?? item.utterance ?? ''; }
    else { promptType = 'sentence'; prompt = item.target ?? item.context ?? ''; }
  } else if (subject === 'writing') {
    if (item.passage || !item.characterLine) { promptType = 'reading'; prompt = [item.context, item.passage ?? item.target].filter(Boolean).join('\n\n'); }
    else { promptType = 'boo'; prompt = item.characterLine; }
  } else {
    prompt = item.target ?? item.passage ?? item.context ?? '';
  }
  return {
    questionId: index + 1,
    itemId: item.id,
    format,
    sentence: prompt,
    prompt,
    promptType,
    answer: '',
    choices: options.length ? options.map((option) => option.text) : null,
    choiceIds: options.map((option) => option.id),
    answerType,
    typeLabel: FORMAT_LABELS[format],
    ...(instruction ? { instruction } : {}),
    // 주차 문제는 /api/audio/lessons/…, 복습 문제는 /api/audio/attempts/{attemptId}/{itemId}로 와요. 자리표시자가 있으면 채웁니다.
    audioUrl: item.audioUrl ? item.audioUrl.replace('{lessonId}', lessonId ?? '').replace('{attemptId}', attemptId ?? '').replace('{itemId}', item.id) : null,
  };
}

function toSubmitResponse(questions: Question[], data: AttemptResult, answers: PracticeAnswer[] = []): SubmitResponse {
  const results = questions.map((question, index) => {
    const found = (data.results ?? []).find((result) => result.itemId === question.itemId);
    const given = answers.find((answer) => answer.questionId === question.questionId);
    return {
      questionId: question.questionId,
      number: index + 1,
      format: question.format,
      formatLabel: question.typeLabel ?? '',
      myAnswer: given?.audio ? (found?.transcript ?? '') : given?.choice ?? given?.text ?? found?.answerText ?? found?.transcript ?? '',
      correct: found?.correct === true,
      ...(!found || found.correct == null ? { unassessed: true } : {}),
      answer: found?.modelAnswer ?? '',
      explanation: found?.explanation ?? found?.reason ?? '',
    };
  });
  return { results, summary: { correctCount: data.correct ?? results.filter((result) => result.correct).length, total: data.total ?? questions.length, elapsedMinutes: Math.max(1, Math.round((data.elapsedSeconds ?? 0) / 60)) }, ...(Array.isArray(data.corrections) ? { corrections: data.corrections } : {}) };
}

function toPracticeSet(data: AttemptPayload, subject: SubjectId, lessonId: string | undefined, week: number | null): PracticeSet {
  const questions = data.session.items.map((item, index) => toQuestion(item, index, subject, lessonId, data.attemptId));
  const result = data.result && Array.isArray(data.result.results) ? data.result : null;
  return { setId: lessonId ?? data.session.id, attemptId: data.attemptId, title: data.session.title, week, mode: data.session.mode, purpose: data.session.purpose, currentIndex: 0, questions, submitted: result ? toSubmitResponse(questions, result) : null };
}

async function findWeek(courseId: number, lessonId: string): Promise<number | null> {
  try { return (await getCourseWeeks(courseId)).weeks.find((week) => week.lessonId === lessonId)?.week ?? null; }
  catch { return null; }
}

/** lessonId가 없으면 학생 홈의 이번 주 lessonId를 쓰고, 그것도 없으면 자유 연습(mode)으로 시작합니다. */
async function startAttempt(setId: number | string | undefined, subject: SubjectId): Promise<PracticeSet> {
  const courseId = getCourseIdFromLegacySubject(subject);
  let lessonId = typeof setId === 'string' ? setId : undefined;
  let week: number | null = null;
  if (lessonId) week = await findWeek(courseId, lessonId);
  else {
    const home = await getCourseHome(courseId);
    lessonId = home.practice?.lessonId;
    week = lessonId ? home.week : null;
  }
  const data = await fetchRequest<AttemptPayload>({ method: 'POST', path: '/api/attempts', body: lessonId ? { lessonId } : { mode: FREE_MODE[subject], courseId: await toRealCourseId(courseId) } });
  return toPracticeSet(data, subject, lessonId, week);
}

/**
 * 주차 복습 문제 열기(POST /api/lessons/{lessonId}/review, Body 없음). 응답은 주차 문제와 같은 { attemptId, session, result? }예요.
 * 처음 열 때는 AI 출제로 수십 초 걸려서 시간 제한을 넉넉히(2분) 둡니다. 학생당 주차마다 한 세트라 다시 열면 같은 세트가 오고,
 * 제출했으면 result(채점 결과)도 같이 와요. 제출·채점은 주차 문제와 같은 POST /api/attempts/{attemptId}/submit을 씁니다.
 */
async function startReview(lessonId: string, subject: SubjectId, week?: number | null): Promise<PracticeSet> {
  const courseId = getCourseIdFromLegacySubject(subject);
  const data = await fetchRequest<AttemptPayload>({ method: 'POST', path: `/api/lessons/${encodeURIComponent(lessonId)}/review`, timeoutMs: 120_000 });
  const reviewWeek = week ?? await findWeek(courseId, lessonId);
  return { ...toPracticeSet(data, subject, lessonId, reviewWeek), purpose: data.session.purpose ?? 'weekly_review' };
}
/** 복습 문제 세트인지(session.purpose가 weekly_review) */
export const isReviewSet = (set: Pick<PracticeSet, 'purpose'> | null | undefined) => set?.purpose === 'weekly_review';
/** 화면 위쪽 주차 표시. 복습 세트면 "N주차 복습", 자유 연습이면 "자유 연습" */
export const practiceWeekLabel = (set: Pick<PracticeSet, 'week' | 'purpose'> | null | undefined) => set?.week != null ? `${set.week}주차${isReviewSet(set) ? ' 복습' : ''}` : isReviewSet(set) ? '주차 복습' : '자유 연습';
// ───────────────────────── 목(mock) ─────────────────────────
const mockSourceFor = (setId: number) => setId % 10 === 2 ? WRITING_READING_QUESTIONS : setId % 10 === 3 ? SPEAKING_PRACTICE_QUESTIONS : READING_QUESTIONS;
function questionsFor(setId: number): Question[] {
  const source = mockSourceFor(setId);
  const grammarFormats = ['FORM_WRITE', 'FILL_BLANK', 'FIX_PART', 'REWRITE', 'MULTIPLE_CHOICE'] as const;
  const writingFormats = ['FIND_INFO', 'FIND_PURPOSE', 'WRITE_REQUIRED', 'REPLY', 'MULTIPLE_CHOICE'] as const;
  const speakingFormats = ['LISTEN', 'REPLY_LINE', 'SPEAK', 'READ_ALOUD', 'MULTIPLE_CHOICE'] as const;
  return source.map((item, index) => {
    const format = (setId % 10 === 2 ? writingFormats : setId % 10 === 3 ? speakingFormats : grammarFormats)[index];
    const choice = ('responseType' in item ? item.responseType === 'choice' : item.type === 'choice');
    const audio = 'responseType' in item && item.responseType === 'recording';
    return {
      questionId: setId * 10 + index + 1,
      // 목 문항 id(서버의 itemId 역할). 부분 교정 표시를 위해 목 교정 목록과 연결합니다.
      itemId: item.id,
      format,
      sentence: item.prompt,
      choices: item.options ?? null,
      answer: item.answer,
      explanation: item.explanation,
      sourcePage: 29 + index,
      instruction: item.instruction,
      typeLabel: item.label,
      answerType: audio ? 'AUDIO' as const : choice ? 'CHOICE' as const : 'TEXT' as const,
      prompt: item.prompt,
      promptType: 'promptType' in item ? item.promptType : null,
    };
  });
}
const MOCK_DEFAULT_SET: Record<SubjectId, number> = { grammar: 1, writing: 2, speaking: 3 };
/**
 * 목 채점. 서술형·녹음 문항은 화면 확인용으로 config의 mockResult(정답·오답·부분 교정·답 안 함)를 그대로 쓰고,
 * 객관식은 실제로 고른 보기로 채점합니다. 부분 교정 문항은 서버처럼 corrections에 교정을 함께 담아요.
 */
function mockSubmit(set: PracticeSet, answers: PracticeAnswer[], elapsedSeconds: number): SubmitResponse {
  const source = typeof set.setId === 'number' ? mockSourceFor(set.setId) : [];
  const corrections: NonNullable<SubmitResponse['corrections']> = [];
  const results = set.questions.map((question, index) => {
    const given = answers.find((item) => item.questionId === question.questionId);
    const plan = given?.choice ? undefined : source[index]?.mockResult;
    const base = { questionId: question.questionId, number: index + 1, format: question.format, formatLabel: question.typeLabel ?? '문제 풀이', answer: question.answer, explanation: question.explanation ?? '정답과 표현을 확인해 보세요.' };
    if (plan) {
      if (plan.status === 'partial' && question.itemId) corrections.push({ correctionId: index + 1, itemId: question.itemId, tag: question.typeLabel ?? '교정', original: plan.myAnswer, corrected: plan.corrected ?? question.answer, explanation: question.explanation ?? '' });
      return { ...base, myAnswer: plan.myAnswer, correct: plan.status === 'correct', ...(plan.feedback ? { feedback: plan.feedback } : {}) };
    }
    const myAnswer = given?.audio ? '(녹음 답변)' : given?.choice ?? given?.text ?? '';
    const correct = given?.audio ? true : myAnswer.toLocaleLowerCase() === question.answer.toLocaleLowerCase();
    return { ...base, myAnswer, correct, ...(!correct && myAnswer ? { feedback: '고른 보기와 정답을 비교해 보세요.' } : {}) };
  });
  return { results, summary: { correctCount: results.filter((result) => result.correct).length, total: results.length, elapsedMinutes: Math.max(1, Math.round(elapsedSeconds / 60)) }, ...(corrections.length ? { corrections } : {}) };
}

// ───────────────────────── 공개 API ─────────────────────────
const inflight = new Map<string, Promise<PracticeSet>>();
/**
 * 연습 문제 세트를 엽니다.
 * 서버: lessonId(문자열)면 `POST /api/attempts { lessonId }`, 없으면 이번 주 lessonId 또는 자유 연습 `{ mode }`.
 * 이미 제출한 주차는 `submitted`에 채점 결과가 함께 옵니다. 목: 숫자 setId로 기존 데모 문제를 돌려줍니다.
 */
export type PracticeOpenOptions = { /** 주차 복습 문제로 열기(주차 목록의 "복습하기") */ review?: boolean; /** 복습할 주차(제목 표시용) */ week?: number | null };
export function getPracticeSet(setId: number | string | undefined, subject: SubjectId = 'grammar', options: PracticeOpenOptions = {}): Promise<PracticeSet> {
  if (USE_MOCK) {
    const mockId = typeof setId === 'number' ? setId : MOCK_DEFAULT_SET[subject];
    // 목: 복습은 같은 데모 문제를 "N주차 복습"으로 보여 줘요.
    if (options.review) { const week = options.week ?? WEEK.no; return mockRequest<PracticeSet>('REVIEW', () => ({ setId: mockId, title: `${week}주차 복습`, week, purpose: 'weekly_review', textbook: { materialId: 1, title: 'Português A1', page: 29, pageImageUrl: null }, currentIndex: 0, questions: questionsFor(mockId) })); }
    return mockRequest<PracticeSet>('B3', () => ({ setId: mockId, title: '이번 주 연습', week: WEEK.no, textbook: { materialId: 1, title: 'Português A1', page: 29, pageImageUrl: null }, currentIndex: 0, questions: questionsFor(mockId) }));
  }
  if (options.review && typeof setId !== 'string') return Promise.reject(new ApiError(409, 'REVIEW_NOT_READY', '이 주차는 복습 문제를 열 수 없어요.'));
  const key = `${subject}:${options.review ? 'review:' : ''}${typeof setId === 'string' ? setId : ''}`;
  const pending = inflight.get(key);
  if (pending) return pending;
  const promise = (options.review ? startReview(setId as string, subject, options.week) : startAttempt(setId, subject)).finally(() => { inflight.delete(key); });
  inflight.set(key, promise);
  return promise;
}

/**
 * 모든 문항 답안을 한 번에 제출·채점합니다(`POST /api/attempts/{attemptId}/submit`, multipart).
 * 필드 이름은 문항 id, 값은 text=입력한 글 / choice=선택지 id / audio=녹음 파일(3MB 이하).
 */
export function submitPracticeSet(set: PracticeSet, answers: PracticeAnswer[], elapsedSeconds = 180): Promise<SubmitResponse> {
  if (USE_MOCK || !set.attemptId) return mockRequest<SubmitResponse>('B6', () => mockSubmit(set, answers, elapsedSeconds));
  return (async () => {
    const attemptId = set.attemptId as string;
    const form = new FormData();
    for (const question of set.questions) {
      const given = answers.find((answer) => answer.questionId === question.questionId);
      const itemId = question.itemId as string;
      if (question.answerType === 'AUDIO') {
        if (!given?.audio) throw new ApiError(400, 'INVALID_INPUT', '모든 문항에 답해 주세요.');
        if (given.audio.size > MAX_AUDIO_BYTES) throw new ApiError(400, 'AUDIO_TOO_LARGE', '녹음 파일은 3MB 이하만 보낼 수 있어요. 더 짧게 다시 녹음해 주세요.');
        const type = given.audio.type;
        form.append(itemId, given.audio, `${itemId}.${type.includes('ogg') ? 'ogg' : type.includes('mp4') ? 'mp4' : 'webm'}`);
      } else if (question.answerType === 'CHOICE') {
        const optionIndex = (question.choices ?? []).indexOf(given?.choice ?? '');
        const optionId = question.choiceIds?.[optionIndex];
        if (optionIndex < 0 || !optionId) throw new ApiError(400, 'INVALID_INPUT', '모든 문항에 답해 주세요.');
        form.append(itemId, optionId);
      } else {
        if (!given?.text?.trim()) throw new ApiError(400, 'INVALID_INPUT', '모든 문항에 답해 주세요.');
        if (given.text.length > MAX_TEXT_LENGTH) throw new ApiError(400, 'INVALID_INPUT', '답변은 2000자까지 쓸 수 있어요.');
        form.append(itemId, given.text);
      }
    }
    const data = await fetchRequest<AttemptResult>({ method: 'POST', path: `/api/attempts/${encodeURIComponent(attemptId)}/submit`, body: form });
    return toSubmitResponse(set.questions, data, answers);
  })();
}

/** 완료 화면 요약은 별도 API 없이 제출 응답으로 계산합니다. */
export function buildPracticeSummary(subject: SubjectId, b6: SubmitResponse, week: number | null): PracticeSummary {
  const { correctCount, total, elapsedMinutes } = b6.summary;
  const message = subject === 'writing' ? '작문·독해 문항을 풀고 예시 답안과 해설을 확인했어요.' : subject === 'speaking' ? '회화 문항을 풀고 예시 답안과 해설을 확인했어요.' : `문법 ${total}문제를 모두 풀었어요. 오늘의 결과를 확인해 보세요.`;
  return {
    subject: subject === 'writing' ? 'WRITING' : subject === 'speaking' ? 'SPEAKING' : 'GRAMMAR',
    eyebrow: week != null ? `LEITURA · ${week}주차` : 'LEITURA',
    title: 'Muito bem!',
    message,
    stats: [{ label: '정답', value: correctCount, suffix: `/ ${total}` }, { label: '정확도', value: total ? Math.round((correctCount / total) * 100) : 0, suffix: '%' }, { label: '연습 시간', value: elapsedMinutes, suffix: '분' }],
    corrections: [],
  };
}

/** 회화 질문 음원(`GET /api/audio/...`)은 Bearer 토큰이 필요해서 fetch로 받아 재생용 Blob URL로 바꿉니다. */
export async function fetchQuestionAudio(audioUrl: string): Promise<string> {
  const { blob } = await fetchFile({ method: 'GET', path: audioUrl });
  return URL.createObjectURL(blob);
}

/** 현재 풀 수 있는 주차 문제 한 건(GET /api/lessons) */
export type WeeklyLesson = { lessonId: string; scopeId: number; week: number; label: string; status: string };
/**
 * GET /api/lessons?sectionId= — 수강 중인 분반에서 지금 풀 수 있는(게시됐고 기간 안인) 주차 문제 목록, 최신 주차순.
 * 학생 홈·주차 목록이 `lessonId`를 이미 내려줘서 화면은 이 함수를 부르지 않아요(학생용 과목 응답에는 sectionId도 없음).
 * 수강하지 않는 분반은 404예요.
 */
export function getWeeklyLessons(sectionId: number): Promise<WeeklyLesson[]> {
  if (USE_MOCK) return mockRequest<WeeklyLesson[]>('B3', () => []);
  return fetchRequest<WeeklyLesson[]>({ method: 'GET', path: '/api/lessons', query: { sectionId } });
}

/** 자유 연습 문제 보기(GET /api/practice/{mode}) — 정답·채점 기준은 빠진 학생용 모양이에요. */
export type PracticeView = { id: string; mode: string; purpose: string; title: string; timeSeconds?: number; items: PracticeItem[] };
/**
 * GET /api/practice/{mode} — mode: grammar / literacy / conversation(그 밖의 값은 400).
 * 풀려면 `POST /api/attempts { mode, courseId }`로 시도를 시작해야 해서(getPracticeSet), 화면은 시작 응답의 session을 바로 씁니다.
 */
export function getPracticeView(mode: 'grammar' | 'literacy' | 'conversation'): Promise<PracticeView> {
  if (USE_MOCK) return mockRequest<PracticeView>('B3', () => ({ id: `${mode}-practice`, mode, purpose: 'practice', title: '연습', items: [] }));
  return fetchRequest<PracticeView>({ method: 'GET', path: `/api/practice/${mode}` });
}