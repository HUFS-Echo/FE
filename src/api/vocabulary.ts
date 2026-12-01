/**
 * 단어장 · 단어 테스트 API (노션 API 명세서 "단어장" 6개)
 *
 * - GET  /student/vocab?week=           단어장 목록 (week 없으면 전체 80개)
 * - GET  /student/vocab/today           오늘의 단어
 * - GET  /student/vocab/test?week=      단어 테스트 (정답 위치 answerIndex 포함, 채점은 화면에서)
 * - POST /student/vocab/mistakes        테스트 결과 저장 (테스트를 마칠 때 한 번만)
 * - GET  /student/vocab/mistakes        틀린 단어 목록 (최근 틀린 순)
 * - GET  /api/audio/vocab/{wordId}      단어 듣기 (WAV, Bearer 필요 → fetch + Blob)
 *
 * 목 모드(VITE_USE_MOCK 미설정/true)에서는 같은 모양의 mock 데이터로 동작하고, 오답·점수는 localStorage에 저장합니다.
 */
import { fail, fetchFile, fetchRequest, request } from './client';

export type VocabWord = {
  id: number;
  week: number;
  /** 사전 표기 그대로: (B) 브라질 / (P) 포르투갈, aluno/a 등 */
  word: string;
  /** 품사 원문: 명사(여), 동사, 형용사 … */
  pos: string;
  meaning: string;
  /** 틀린 단어 목록에서만: 마지막으로 틀렸을 때 고른 보기(건너뛰었으면 null) */
  myAnswer?: string | null;
  /** 틀린 단어 목록에서만: 마지막으로 틀린 시각(서울) */
  missedAt?: string;
};
export type VocabList = { total: number; weeks: { week: number; count: number }[]; words: VocabWord[] };
export type VocabMistakes = { total: number; words: VocabWord[] };
export type VocabTestQuestion = { wordId: number; week: number; meaning: string; pos: string; options: string[]; answerIndex: number };
export type VocabSubmit = { week?: number | null; wrong: { wordId: number; myAnswer: string | null }[]; correctWordIds: number[] };
export type VocabSubmitResult = { correct: number; total: number; previousCorrect: number | null; mistakes: VocabMistakes };

/* ── 서버 호출 ───────────────────────────────────────────────── */

/** GET /student/vocab */
export function getVocabulary(week?: number) {
  return request<VocabList>('VOCAB1', () => mockList(week), () => fetchRequest<VocabList>({ method: 'GET', path: '/student/vocab', query: { week } }));
}
/** GET /student/vocab/today — 서울 날짜 기준 하루 한 단어(모든 학생 같은 단어) */
export function getTodayVocab() {
  return request<VocabWord>('VOCAB2', () => mockToday(), () => fetchRequest<VocabWord>({ method: 'GET', path: '/student/vocab/today' }));
}
/** GET /student/vocab/test — 고른 주차 단어를 전부 섞어 출제. week가 없으면 전체 */
export async function createVocabTest(week?: number | null) {
  const data = await request<{ questions: VocabTestQuestion[] }>('VOCAB3', () => mockTest(week ?? undefined), () => fetchRequest<{ questions: VocabTestQuestion[] }>({ method: 'GET', path: '/student/vocab/test', query: { week: week ?? undefined } }));
  // 서버가 섞어 주지만, 화면에서도 문제 순서와 보기 순서를 한 번 더 섞습니다(정답 위치 answerIndex는 보기가 움직인 만큼 맞춰 줍니다).
  return { ...data, questions: shuffleQuestions(data.questions) };
}
/** 문제 순서와 각 문제의 보기 순서를 무작위로 섞고, 섞인 보기에 맞게 answerIndex를 다시 계산합니다. */
export function shuffleQuestions(questions: VocabTestQuestion[]): VocabTestQuestion[] {
  return shuffle(questions).map((question) => {
    const answer = question.options[question.answerIndex];
    const options = shuffle(question.options);
    return { ...question, options, answerIndex: Math.max(0, options.indexOf(answer)) };
  });
}
/** POST /student/vocab/mistakes — 테스트를 마칠 때 한 번만 호출. 점수 기록 + 틀린 단어 갱신 */
export function submitVocabResult(body: VocabSubmit) {
  return request<VocabSubmitResult>('VOCAB4', () => mockSubmit(body), () => fetchRequest<VocabSubmitResult>({ method: 'POST', path: '/student/vocab/mistakes', body: { ...body, week: body.week ?? null } }));
}
/** GET /student/vocab/mistakes — 아직 다시 맞히지 않은 틀린 단어(최근 틀린 순). 주차 필터는 화면에서 */
export function getVocabMistakes() {
  return request<VocabMistakes>('VOCAB5', () => mockMistakes(), () => fetchRequest<VocabMistakes>({ method: 'GET', path: '/student/vocab/mistakes' }));
}

const audioCache = new Map<number, string>();
/**
 * GET /api/audio/vocab/{wordId} — <audio src>로 바로 부르면 토큰이 안 붙어 401이 나므로 fetch로 받아 Blob URL로 바꿉니다.
 * 처음 듣는 단어는 서버가 음성을 만드는 데 몇 초 걸릴 수 있고, 받은 음원은 다시 요청하지 않도록 기억해 둡니다.
 */
export async function getVocabAudioUrl(wordId: number): Promise<string> {
  const cached = audioCache.get(wordId);
  if (cached) return cached;
  const { blob } = await fetchFile({ method: 'GET', path: `/api/audio/vocab/${wordId}` });
  const url = URL.createObjectURL(blob);
  audioCache.set(wordId, url);
  return url;
}

/* ── 화면 쪽 저장(서버 API 아님): 이어 풀기 · 결과 화면 복원 ─────────────── */
const PROGRESS_KEY = 'hufs-echo.vocab.progress.v3';
const LAST_WEEK_KEY = 'hufs-echo.vocab.last-week.v1';
const RESULT_KEY = 'hufs-echo.vocab.last-result.v2';
/** answers의 키는 문제 번호(0부터), 값은 고른 보기 번호(건너뛰었으면 null) */
export type VocabProgress = { week: number | null; questions: VocabTestQuestion[]; answers: Record<string, number | null>; /** 마지막으로 보던 문제 번호(0부터). 없으면 푼 문제 수 */ index?: number };
export type VocabStoredResult = { week: number | null; result: VocabSubmitResult; wrongIds: number[] };
function readJson<T>(key: string): T | null { try { return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null; } catch { return null; } }
function writeJson(key: string, value: unknown) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장 공간이 없어도 화면은 계속 동작 */ } }
/** 풀던 테스트는 주차(전체 포함)마다 따로 저장해서, 주차별로 각자 이어 풀 수 있습니다. */
const weekKey = (week: number | null) => String(week ?? 'all');
const readAllProgress = () => readJson<Record<string, VocabProgress>>(PROGRESS_KEY) ?? {};
export const getVocabProgress = (week: number | null) => readAllProgress()[weekKey(week)] ?? null;
export function saveVocabProgress(progress: VocabProgress) {
  writeJson(PROGRESS_KEY, { ...readAllProgress(), [weekKey(progress.week)]: progress });
  try { localStorage.setItem(LAST_WEEK_KEY, weekKey(progress.week)); } catch { /* 저장 공간이 없어도 화면은 계속 동작 */ }
}
export function clearVocabProgress(week: number | null) {
  const all = readAllProgress();
  delete all[weekKey(week)];
  writeJson(PROGRESS_KEY, all);
}
/** 마지막으로 풀던 테스트의 주차(전체면 null). 새로고침 후 어느 테스트로 돌아갈지 정할 때 씁니다. */
export function getLastVocabWeek(): number | null {
  const value = localStorage.getItem(LAST_WEEK_KEY);
  return value && value !== 'all' && Number.isFinite(Number(value)) ? Number(value) : null;
}
export const getStoredVocabResult = () => readJson<VocabStoredResult>(RESULT_KEY);
export const saveStoredVocabResult = (value: VocabStoredResult) => writeJson(RESULT_KEY, value);

/* ── mock (서버와 같은 모양) ──────────────────────────────────── */
const SEED: VocabWord[] = [
  { id: 1, week: 1, word: 'água', pos: '명사(여)', meaning: '물' },
  { id: 2, week: 1, word: 'abacaxi(B) / ananás(P)', pos: '명사(남)', meaning: '파인애플' },
  { id: 3, week: 1, word: 'aluno/a', pos: '명사(남/여)', meaning: '학생' },
  { id: 4, week: 1, word: 'amigo/a', pos: '명사(남/여)', meaning: '친구' },
  { id: 5, week: 1, word: 'arroz', pos: '명사(남)', meaning: '쌀, 밥' },
  { id: 6, week: 2, word: 'aula', pos: '명사(여)', meaning: '수업' },
  { id: 7, week: 2, word: 'casa', pos: '명사(여)', meaning: '집' },
  { id: 8, week: 2, word: 'cozinha', pos: '명사(여)', meaning: '부엌' },
  { id: 9, week: 2, word: 'sala', pos: '명사(여)', meaning: '거실' },
  { id: 10, week: 2, word: 'quarto', pos: '명사(남)', meaning: '방, 침실' },
  { id: 11, week: 3, word: 'janela', pos: '명사(여)', meaning: '창문' },
  { id: 12, week: 3, word: 'porta', pos: '명사(여)', meaning: '문' },
  { id: 13, week: 3, word: 'mesa', pos: '명사(여)', meaning: '탁자, 식탁' },
  { id: 14, week: 3, word: 'jardim', pos: '명사(남)', meaning: '정원' },
  { id: 15, week: 3, word: 'varanda', pos: '명사(여)', meaning: '베란다' },
  { id: 16, week: 4, word: 'estar', pos: '동사', meaning: '~에 있다, ~이다' },
  { id: 17, week: 4, word: 'limpo/a', pos: '형용사', meaning: '깨끗한' },
  { id: 18, week: 4, word: 'grande', pos: '형용사', meaning: '큰' },
  { id: 19, week: 4, word: 'pequeno/a', pos: '형용사', meaning: '작은' },
  { id: 20, week: 4, word: 'bonito/a', pos: '형용사', meaning: '예쁜' },
];
const MOCK_MISTAKES_KEY = 'hufs-echo.vocab.mock-mistakes.v1';
const MOCK_SCORES_KEY = 'hufs-echo.vocab.mock-scores.v1';
type MockMistake = { myAnswer: string | null; missedAt: string };
const readMistakes = () => readJson<Record<string, MockMistake>>(MOCK_MISTAKES_KEY) ?? {};
const checkWeek = (week?: number | null) => { if (week != null && !SEED.some((word) => word.week === week)) fail(404, 'NOT_FOUND', '없는 주차예요.'); };
function shuffle<T>(items: T[]) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) { const swap = Math.floor(Math.random() * (index + 1)); [copy[index], copy[swap]] = [copy[swap], copy[index]]; }
  return copy;
}
function mockList(week?: number): VocabList {
  checkWeek(week);
  const weeks = [...new Set(SEED.map((word) => word.week))].sort((a, b) => a - b).map((value) => ({ week: value, count: SEED.filter((word) => word.week === value).length }));
  return { total: SEED.length, weeks, words: SEED.filter((word) => !week || word.week === week) };
}
function mockToday(): VocabWord {
  const day = Math.floor(new Date().setHours(0, 0, 0, 0) / 86_400_000);
  return SEED[day % SEED.length];
}
function mockTest(week?: number): { questions: VocabTestQuestion[] } {
  checkWeek(week);
  const pool = SEED.filter((word) => !week || word.week === week);
  return { questions: shuffle(pool).map((word) => {
    const options = shuffle([word.word, ...shuffle(SEED.filter((other) => other.id !== word.id)).slice(0, 3).map((other) => other.word)]);
    return { wordId: word.id, week: word.week, meaning: word.meaning, pos: word.pos, options, answerIndex: options.indexOf(word.word) };
  }) };
}
function mockMistakeList(): VocabMistakes {
  const saved = readMistakes();
  const words = SEED.filter((word) => saved[String(word.id)]).map((word) => ({ ...word, ...saved[String(word.id)] })).sort((a, b) => (b.missedAt ?? '').localeCompare(a.missedAt ?? ''));
  return { total: words.length, words };
}
const mockMistakes = mockMistakeList;
function mockSubmit(body: VocabSubmit): VocabSubmitResult {
  checkWeek(body.week);
  if (!body.wrong.length && !body.correctWordIds.length) fail(400, 'INVALID_INPUT', '결과가 비어 있어요.');
  const known = new Set(SEED.map((word) => word.id));
  if ([...body.wrong.map((item) => item.wordId), ...body.correctWordIds].some((id) => !known.has(id))) fail(400, 'INVALID_INPUT', '없는 단어가 들어 있어요.');
  if (body.wrong.some((item) => (item.myAnswer ?? '').length > 100)) fail(400, 'INVALID_INPUT', '내 답이 너무 길어요.');
  const wrongIds = new Set(body.wrong.map((item) => item.wordId));
  const correctIds = [...new Set(body.correctWordIds)].filter((id) => !wrongIds.has(id));
  const saved = readMistakes();
  const missedAt = new Date().toISOString().slice(0, 19);
  body.wrong.forEach((item) => { saved[String(item.wordId)] = { myAnswer: item.myAnswer, missedAt }; });
  correctIds.forEach((id) => { delete saved[String(id)]; });
  writeJson(MOCK_MISTAKES_KEY, saved);
  const scores = readJson<Record<string, number>>(MOCK_SCORES_KEY) ?? {};
  const scoreKey = String(body.week ?? 'all');
  const previousCorrect = scores[scoreKey] ?? null;
  scores[scoreKey] = correctIds.length;
  writeJson(MOCK_SCORES_KEY, scores);
  return { correct: correctIds.length, total: correctIds.length + wrongIds.size, previousCorrect, mistakes: mockMistakeList() };
}
