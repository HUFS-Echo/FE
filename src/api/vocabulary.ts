/**
 * 단어장 · 단어 테스트 API
 *
 * ⚠️ API 명세 미정 · mock 전용. 백엔드 API가 나오면 이 파일만 교체하면 됩니다.
 * - 목 모드(VITE_USE_MOCK 미설정/true): 아래 mock 단어로 동작하고, 오답·진행 상황은 localStorage에 저장합니다.
 * - 실서버 모드(VITE_USE_MOCK=false): 서버에 해당 API가 없으므로 단어장은 빈 목록을 돌려주고,
 *   테스트 관련 함수는 "준비 중" 오류를 냅니다.
 */
import { fail, request } from './client';

export type VocabPos = 'm.' | 'f.' | 'v.' | 'adj.' | 'art.' | string;
export type VocabWord = {
  wordId: number;
  word: string;
  meaning: string;
  pos: VocabPos;
  gender?: '남성 명사' | '여성 명사';
  week: number;
  example?: string;
  exampleKo?: string;
  /** YYYY-MM-DD */
  addedAt: string;
  lastWrongAnswer?: string | null;
};
export type VocabTestQuestion = { questionId: number; wordId: number; meaning: string; meta: string; choices: string[] };
export type VocabAnswerResult = {
  correct: boolean;
  correctAnswer: string;
  explanation: { word: string; meaning: string; posLabel?: string; example?: string; exampleKo?: string };
  isLast: boolean;
};
export type VocabTestResult = {
  correctCount: number;
  total: number;
  previousCorrectCount: number | null;
  wrong: (VocabWord & { myAnswer: string })[];
};
export type VocabTestSnapshot = { testId: number; questions: VocabTestQuestion[]; answers: Record<string, VocabAnswerResult & { answer: string }> };

/** 건너뛴 문제의 "내 답" 표시 */
export const SKIPPED_ANSWER = '건너뜀';

const WRONG_KEY = 'hufs-echo.vocab.wrong.v1';
const TESTS_KEY = 'hufs-echo.vocab.tests.v1';
const CURRENT_KEY = 'hufs-echo.vocab.current-test.v1';
const HISTORY_KEY = 'hufs-echo.vocab.history.v1';

/* ── mock 단어 (포르투갈어 A1 · 1~3주차) ─────────────────────────────── */
type Seed = Omit<VocabWord, 'addedAt' | 'lastWrongAnswer'> & { ago: number };
const SEED: Seed[] = [
  { wordId: 1, word: 'um, uma', meaning: '하나의(부정관사)', pos: 'art.', week: 1, example: 'Eu tenho uma casa pequena.', exampleKo: '나는 작은 집이 하나 있어요.', ago: 14 },
  { wordId: 2, word: 'estar', meaning: '~에 있다, ~이다', pos: 'v.', week: 1, example: 'A sala está limpa.', exampleKo: '거실이 깨끗해요.', ago: 13 },
  { wordId: 3, word: 'o quarto', meaning: '방, 침실', pos: 'm.', gender: '남성 명사', week: 1, example: 'O quarto é pequeno.', exampleKo: '방이 작아요.', ago: 12 },
  { wordId: 4, word: 'a sala', meaning: '거실', pos: 'f.', gender: '여성 명사', week: 2, example: 'A sala é grande.', exampleKo: '거실이 커요.', ago: 9 },
  { wordId: 5, word: 'a janela', meaning: '창문', pos: 'f.', gender: '여성 명사', week: 2, example: 'A janela está aberta.', exampleKo: '창문이 열려 있어요.', ago: 8 },
  { wordId: 6, word: 'limpo, limpa', meaning: '깨끗한', pos: 'adj.', week: 2, example: 'A cozinha está limpa.', exampleKo: '부엌이 깨끗해요.', ago: 7 },
  { wordId: 7, word: 'o escritório', meaning: '서재, 사무실', pos: 'm.', gender: '남성 명사', week: 2, example: 'O escritório fica em casa.', exampleKo: '서재는 집 안에 있어요.', ago: 6 },
  { wordId: 8, word: 'a porta', meaning: '문', pos: 'f.', gender: '여성 명사', week: 3, example: 'A porta está fechada.', exampleKo: '문이 닫혀 있어요.', ago: 4 },
  { wordId: 9, word: 'a mesa', meaning: '탁자, 식탁', pos: 'f.', gender: '여성 명사', week: 3, example: 'A mesa é de madeira.', exampleKo: '탁자는 나무로 되어 있어요.', ago: 3 },
  { wordId: 10, word: 'o jardim', meaning: '정원', pos: 'm.', gender: '남성 명사', week: 3, example: 'O jardim é bonito.', exampleKo: '정원이 예뻐요.', ago: 2 },
  { wordId: 11, word: 'a casa de banho', meaning: '화장실', pos: 'f.', gender: '여성 명사', week: 3, example: 'Onde fica a casa de banho?', exampleKo: '화장실이 어디예요?', ago: 1 },
  { wordId: 12, word: 'a cozinha', meaning: '부엌', pos: 'f.', gender: '여성 명사', week: 3, example: 'A cozinha fica ao lado da sala.', exampleKo: '부엌은 거실 옆에 있어요.', ago: 0 },
  { wordId: 13, word: 'a varanda', meaning: '베란다', pos: 'f.', gender: '여성 명사', week: 3, example: 'A varanda tem uma mesa.', exampleKo: '베란다에 탁자가 있어요.', ago: 0 },
];

const pad = (value: number) => String(value).padStart(2, '0');
function dateString(daysAgo: number) {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
export const todayString = () => dateString(0);

function readJson<T>(key: string, fallback: T): T {
  try { const value = JSON.parse(localStorage.getItem(key) ?? 'null') as T | null; return value ?? fallback; } catch { return fallback; }
}
const writeJson = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장 공간이 없어도 화면은 계속 동작 */ } };

const allWords = (): VocabWord[] => SEED.map(({ ago, ...word }) => ({ ...word, addedAt: dateString(ago) }));
const readWrong = () => readJson<Record<string, string>>(WRONG_KEY, {});
const readTests = () => readJson<Record<string, { testId: number; questions: VocabTestQuestion[]; answers: VocabTestSnapshot['answers'] }>>(TESTS_KEY, {});
const readHistory = () => readJson<{ testId: number; correctCount: number }[]>(HISTORY_KEY, []);
function shuffle<T>(items: T[]) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) { const swap = Math.floor(Math.random() * (index + 1)); [copy[index], copy[swap]] = [copy[swap], copy[index]]; }
  return copy;
}
export function posLabel(word: Pick<VocabWord, 'pos' | 'gender'>) {
  if (word.gender) return word.gender;
  return word.pos === 'v.' ? '동사' : word.pos === 'adj.' ? '형용사' : word.pos === 'art.' ? '관사' : word.pos;
}
const NOT_READY = () => fail(404, 'VOCAB_NOT_READY', '단어 테스트는 아직 준비 중이에요.');

/** GET 단어장 — 명세 미정(mock 전용). 실서버 모드에서는 빈 목록을 돌려줍니다. */
export function getVocabulary(_courseId: number | null, opts: { week?: number; wrongOnly?: boolean } = {}) {
  return request<{ words: VocabWord[]; weeks: { week: number; count: number }[] }>('VOCAB1', () => {
    const wrong = readWrong();
    let words = allWords().map((word) => ({ ...word, lastWrongAnswer: wrong[String(word.wordId)] ?? null }));
    if (opts.wrongOnly) words = words.filter((word) => word.lastWrongAnswer);
    const weeks = [...new Set(words.map((word) => word.week))].sort((a, b) => a - b).map((week) => ({ week, count: words.filter((word) => word.week === week).length }));
    const filtered = opts.week ? words.filter((word) => word.week === opts.week) : words;
    return { words: filtered.sort((a, b) => b.addedAt.localeCompare(a.addedAt) || b.wordId - a.wordId), weeks };
  }, async () => ({ words: [], weeks: [] }));
}

/** POST 단어 테스트 생성 — 명세 미정(mock 전용). 만든 테스트는 "진행 중인 테스트"로 저장됩니다. */
export function createVocabTest(_courseId: number | null, size = 10, opts: { wrongOnly?: boolean } = {}) {
  return request<{ testId: number; questions: VocabTestQuestion[] }>('VOCAB2', () => {
    const words = allWords();
    const wrong = readWrong();
    const pool = opts.wrongOnly ? words.filter((word) => wrong[String(word.wordId)]) : words;
    if (!pool.length) fail(404, 'VOCAB_EMPTY', '풀 수 있는 단어가 없어요.');
    const questions: VocabTestQuestion[] = shuffle(pool).slice(0, Math.min(size, pool.length)).map((word, index) => ({
      questionId: index + 1,
      wordId: word.wordId,
      meaning: word.meaning,
      meta: `${posLabel(word)} · ${word.week}주차`,
      choices: shuffle([word.word, ...shuffle(words.filter((other) => other.wordId !== word.wordId)).slice(0, 3).map((other) => other.word)]),
    }));
    const testId = Date.now();
    writeJson(TESTS_KEY, { ...readTests(), [String(testId)]: { testId, questions, answers: {} } });
    localStorage.setItem(CURRENT_KEY, String(testId));
    return { testId, questions };
  }, async () => NOT_READY());
}

/** 진행 중(또는 방금 끝난) 테스트 번호 — 새로고침 후 이어 풀기용(mock 전용) */
export function getCurrentVocabTestId(): number | null {
  const id = Number(localStorage.getItem(CURRENT_KEY));
  return id && readTests()[String(id)] ? id : null;
}
export function getVocabTest(testId: number) {
  return request<VocabTestSnapshot | null>('VOCAB2', () => readTests()[String(testId)] ?? null, async () => null);
}
export function clearCurrentVocabTest() { localStorage.removeItem(CURRENT_KEY); }

/** POST 단어 테스트 답 제출 — 명세 미정(mock 전용). 빈 문자열은 "건너뛰기"로 보고 오답 처리합니다. */
export function answerVocabTest(testId: number, questionId: number, answer: string) {
  return request<VocabAnswerResult>('VOCAB3', () => {
    const tests = readTests();
    const test = tests[String(testId)];
    if (!test) fail(404, 'TEST_NOT_FOUND', '단어 테스트를 찾을 수 없어요.');
    const question = test.questions.find((item) => item.questionId === questionId);
    if (!question) fail(404, 'QUESTION_NOT_FOUND', '문제를 찾을 수 없어요.');
    const saved = test.answers[String(questionId)];
    if (saved) return saved;
    const word = allWords().find((item) => item.wordId === question.wordId);
    if (!word) fail(404, 'WORD_NOT_FOUND', '단어를 찾을 수 없어요.');
    const skipped = !answer;
    const correct = !skipped && answer === word.word;
    const wrong = readWrong();
    if (correct) delete wrong[String(word.wordId)]; else wrong[String(word.wordId)] = skipped ? SKIPPED_ANSWER : answer;
    writeJson(WRONG_KEY, wrong);
    const result: VocabAnswerResult = {
      correct, correctAnswer: word.word, isLast: questionId >= test.questions.length,
      explanation: { word: word.word, meaning: word.meaning, posLabel: posLabel(word), example: word.example, exampleKo: word.exampleKo },
    };
    test.answers[String(questionId)] = { ...result, answer };
    writeJson(TESTS_KEY, { ...tests, [String(testId)]: test });
    if (result.isLast) {
      const history = readHistory().filter((item) => item.testId !== testId);
      writeJson(HISTORY_KEY, [...history, { testId, correctCount: Object.values(test.answers).filter((item) => item.correct).length }]);
    }
    return result;
  }, async () => NOT_READY());
}

/** GET 단어 테스트 결과 — 명세 미정(mock 전용) */
export function getVocabTestResult(testId: number) {
  return request<VocabTestResult>('VOCAB4', () => {
    const test = readTests()[String(testId)];
    if (!test) fail(404, 'TEST_NOT_FOUND', '단어 테스트를 찾을 수 없어요.');
    const words = allWords();
    const wrong = test.questions.flatMap((question) => {
      const answer = test.answers[String(question.questionId)];
      const word = words.find((item) => item.wordId === question.wordId);
      return word && answer && !answer.correct ? [{ ...word, lastWrongAnswer: answer.answer || SKIPPED_ANSWER, myAnswer: answer.answer || SKIPPED_ANSWER }] : [];
    });
    const previous = readHistory().filter((item) => item.testId !== testId && item.testId < testId).at(-1);
    return { correctCount: Object.values(test.answers).filter((item) => item.correct).length, total: test.questions.length, previousCorrectCount: previous?.correctCount ?? null, wrong };
  }, async () => NOT_READY());
}
