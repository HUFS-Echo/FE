import { fetchRequest, isMockActive, mockRequest } from './client';
import { toRealCourseId } from './courseIds';
import { resolveSectionId } from './profCourses';
import type { ApiQuery, ErrorReport, WeeklySummary } from './types';

// ───────────────────────── 목(mock) ─────────────────────────
const summaries: Record<number, { headline: string; body: string }> = {
  1: { headline: '관사와 명사의 성·수 일치 오류가 가장 많이 반복됐어요.', body: '19명이 남성 명사 앞에 uma를 쓴 것으로 보여요. 전치사 축약 오류도 늘어서 다음 수업에서 짧게 다시 짚어 보면 좋겠어요.' },
  2: { headline: '과거형 시제 일관성 오류가 가장 많이 반복됐어요.', body: '과거 경험을 쓰면서 문장마다 시제를 유지하는 데 실수가 많아요. 시간 순서로 문장을 잇는 글쓰기 연습이 도움이 될 것 같아요.' },
  3: { headline: '정중한 주문 표현과 가격 질문을 더 연습해야 해요.', body: '원하는 메뉴는 잘 말하지만 정중한 요청과 가격 질문을 이어 가는 데 어려움이 있어요. 짧은 역할극으로 주문부터 인사까지 연습하면 효과적일 것으로 보여요.' },
};
type SampleRow = { errorCode: string; label: string; studentCount: number; count: number; original: string; corrected: string; moreExamples: string[] };
const sampleRows: Record<number, SampleRow[]> = {
  1: [
    { errorCode: 'gender_agreement_mismatch', label: '남성·여성 형태가 일치하지 않음', studentCount: 19, count: 27, original: 'uma café', corrected: 'um café', moreExamples: ['Eu quero uma café.', 'A conta são oito euros.'] },
    { errorCode: 'preposition_contraction', label: '전치사 축약(em + a / a + a)', studentCount: 14, count: 18, original: 'no mesa', corrected: 'na mesa', moreExamples: ['O menu está no mesa.', 'Eu vou a a loja.'] },
    { errorCode: 'ser_estar', label: 'ser / estar 구분', studentCount: 9, count: 11, original: 'Eu sou cansada.', corrected: 'Eu estou cansada.', moreExamples: ['Hoje sou cansado.', 'A loja é fechada agora.'] },
    { errorCode: 'adjective_agreement', label: '형용사 성 일치', studentCount: 7, count: 8, original: 'festa divertido', corrected: 'festa divertida', moreExamples: ['A comida é gostoso.', 'Uma cidade bonito.'] },
  ],
  2: [
    { errorCode: 'tense_consistency', label: '과거형 시제 일관성', studentCount: 16, count: 21, original: 'Eu vou à festa ontem.', corrected: 'Eu fui à festa ontem.', moreExamples: ['Eu estudei e depois vou dormir.', 'Nós foi ao mercado.'] },
    { errorCode: 'sentence_linking', label: '문장 연결', studentCount: 12, count: 14, original: 'Eu gostei. A festa foi boa.', corrected: 'Eu gostei porque a festa foi boa.', moreExamples: ['A comida estava boa. Eu comi muito.'] },
    { errorCode: 'adjective_agreement', label: '형용사 성·수 일치', studentCount: 9, count: 10, original: 'A festa foi divertido.', corrected: 'A festa foi divertida.', moreExamples: ['As comidas estavam bom.'] },
    // 학생 답이 모두 비어 있으면 서버는 example을 null로 줘요(목에서도 같은 상황을 보여 줍니다).
    { errorCode: 'missing_answer_detail', label: '필수 정보 누락', studentCount: 7, count: 7, original: '', corrected: '', moreExamples: [] },
  ],
  3: [
    { errorCode: 'polite_request', label: '정중한 주문 표현', studentCount: 15, count: 19, original: 'Quero café.', corrected: 'Queria um café, por favor.', moreExamples: ['Me dá água.', 'Quero conta.'] },
    { errorCode: 'price_question', label: '가격 질문·응답', studentCount: 12, count: 13, original: 'Quanto?', corrected: 'Quanto custa?', moreExamples: ['É muito?', 'Custa quanto isso?'] },
    { errorCode: 'order_detail', label: '주문 내용 구체화', studentCount: 9, count: 9, original: 'Quero açaí.', corrected: 'Quero um açaí pequeno com morango.', moreExamples: ['Eu quero café grande.'] },
  ],
};
const dates: Record<number, [string, string]> = { 1: ['2026-11-03', '2026-11-09'], 2: ['2026-11-10', '2026-11-16'], 3: ['2026-11-17', '2026-11-23'], 4: ['2026-11-24', '2026-11-30'], 5: ['2026-12-01', '2026-12-07'] };
const courseTitles: Record<number, string> = { 1: '포르투갈어 문법', 2: '포르투갈어 읽기와 쓰기', 3: '포르투갈어 회화' };
const SUBMITTED = 45;
/** 목: 1~3주차는 오류 집계가 있고, 4·5주차는 제출이 없어요(no_data 확인용). */
function mockErrorReport(filters: ApiQuery = {}) { return mockRequest<ErrorReport>('#56', () => {
  const courseId = filters.courseId ?? 1; const sectionId = filters.sectionId ?? 1; const week = filters.week ?? 3;
  const [startDate, endDate] = dates[week] ?? [null, null];
  const hasData = week <= 3;
  const rows = hasData ? sampleRows[courseId] ?? sampleRows[1] : [];
  return {
    courseId, courseTitle: courseTitles[courseId] ?? courseTitles[1], sectionId, section: `${String(sectionId).padStart(2, '0')}분반`,
    week: startDate ? week : null, startDate, endDate, submittedStudents: hasData ? SUBMITTED : 0,
    errors: rows.slice(0, filters.limit ?? 10).map((row, index) => ({ rank: index + 1, errorCode: row.errorCode, label: row.label, studentCount: row.studentCount, rate: hasData ? Math.round((row.studentCount / SUBMITTED) * 100) : null, count: row.count, example: row.original ? { original: row.original, corrected: row.corrected } : null, moreExamples: row.moreExamples })),
  };
}); }
function mockWeeklySummary(filters: ApiQuery = {}) { return mockRequest<WeeklySummary>('#57', () => {
  const courseId = filters.courseId ?? 1; const sectionId = filters.sectionId ?? 1; const week = filters.week ?? 3;
  if (week > 3) return { courseId, sectionId, week, status: 'no_data', headline: '아직 분석할 학습 기록이 없어요.', body: null, language: 'KO', generatedAt: null, stale: false };
  const summary = summaries[courseId] ?? summaries[1];
  // 목: 2주차는 "지난 분석(stale)" 표시를 확인할 수 있게 둡니다.
  return { courseId, sectionId, week, status: 'ready', headline: summary.headline, body: summary.body, language: 'KO', generatedAt: '2026-12-02T10:15:30', stale: week === 2, basedOn: { submittedStudents: SUBMITTED, topErrors: (sampleRows[courseId] ?? sampleRows[1]).slice(0, 3).map((row) => ({ label: row.label, studentCount: row.studentCount, rate: Math.round((row.studentCount / SUBMITTED) * 100) })) } };
}); }

// ───────────────────────── 실제 서버 연동 ─────────────────────────
/**
 * 화면 필터(과목 1·2·3 슬롯, "01"분반 번호)를 서버의 실제 courseId·sectionId(GET /prof/courses 기준)로 바꿔 쿼리를 만듭니다.
 * 주차를 안 보내면 서버가 이번 주를 씁니다.
 */
async function reportQuery(filters: ApiQuery) {
  const slot = filters.courseId ?? 1;
  return { courseId: await toRealCourseId(slot), sectionId: await resolveSectionId(slot, filters.sectionId ?? 1), week: filters.week };
}

/** #56 GET /prof/reports/errors — 오류 유형 상세(학생 수 → 교정 건수 순). Bearer(교수, 담당 과목만) */
export async function getErrorReport(filters: ApiQuery = {}): Promise<ErrorReport> {
  if (isMockActive()) return mockErrorReport(filters);
  return fetchRequest<ErrorReport>({ method: 'GET', path: '/prof/reports/errors', query: { ...(await reportQuery(filters)), limit: filters.limit } });
}
/**
 * #57 GET /prof/reports/summary — AI 주간 분석. 처음 만들거나 집계가 바뀌면 AI를 불러 최대 1분쯤 걸려서 시간 제한을 넉넉히(90초) 둡니다.
 * 서버가 주차·언어별로 저장해 두고 다시 쓰므로 화면에서는 따로 캐시하지 않아요. AI 실패 + 저장본 없음이면 503 AI_UNAVAILABLE.
 */
export async function getWeeklySummary(filters: ApiQuery = {}): Promise<WeeklySummary> {
  if (isMockActive()) return mockWeeklySummary(filters);
  return fetchRequest<WeeklySummary>({ method: 'GET', path: '/prof/reports/summary', query: await reportQuery(filters), timeoutMs: 90_000 });
}
