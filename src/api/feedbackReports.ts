import { WEEK } from '../config/learning';
import { getDemoState, updateDemoState } from '../lib/demoStore';
import { ApiError, USE_MOCK, fail, fetchRequest, mockRequest } from './client';
import { toRealCourseId } from './courseIds';
import { resolveSectionId } from './profCourses';
import type { ApiQuery, FeedbackReport, FeedbackReports } from './types';

type ListFilters = ApiQuery & { status?: 'OPEN' | 'RESOLVED' };
type ResolveInput = { resolution: 'AI_CORRECT' | 'AI_ERROR' | 'CUSTOM'; correctedText?: string; explanation?: string };
type ReportState = { reportId: number; status: string; resolution: string | null };

/**
 * B13 GET /prof/feedback-reports?courseId=&sectionId=&week=&status=OPEN|RESOLVED — Bearer(교수만)
 * 그 주차 신고 = 그 주차 문제의 교정 + 그 주차 기간에 과목을 골라 한 자유 연습의 교정(week: null).
 * counts는 status와 상관없이 그 주차 기준이에요.
 */
function mockFeedbackReports(filters: ListFilters = {}) {
  return mockRequest<FeedbackReports>('B13', () => {
    const week = filters.week ?? WEEK.no;
    // 목에서는 자유 연습 신고(week null)를 데모의 이번 주(WEEK.no)에 속한 것으로 봅니다.
    const inWeek = getDemoState().feedback
      .filter((item) => (!filters.courseId || item.courseId === filters.courseId)
        && (!filters.sectionId || item.sectionId === filters.sectionId)
        && (item.week === week || (item.week === null && week === WEEK.no)))
      .sort((a, b) => Date.parse(b.reportedAt) - Date.parse(a.reportedAt));
    const reports: FeedbackReport[] = inWeek
      .filter((item) => !filters.status || item.status === filters.status)
      .map((item) => ({
        reportId: item.reportId,
        type: item.type,
        typeLabel: item.typeLabel,
        reportedAt: item.reportedAt,
        week: item.week,
        sourcePage: item.sourcePage,
        student: item.student,
        studentSentence: item.studentSentence,
        aiCorrection: item.aiCorrection,
        aiExplanation: item.aiExplanation,
        comment: item.comment,
        status: item.status,
        resolution: item.resolution,
        customText: item.correctedText ?? null,
        customExplanation: item.customExplanation ?? null,
      }));
    const byType = new Map<string, { type: string; typeLabel: string; count: number }>();
    inWeek.forEach((item) => byType.set(item.type, { type: item.type, typeLabel: item.typeLabel, count: (byType.get(item.type)?.count ?? 0) + 1 }));
    const correctionCount = 386;
    return {
      courseId: filters.courseId ?? 1,
      sectionId: filters.sectionId ?? 1,
      week,
      counts: {
        open: inWeek.filter((item) => item.status === 'OPEN').length,
        resolved: inWeek.filter((item) => item.status === 'RESOLVED').length,
      },
      reports,
      quality: {
        reportRate: Math.round((inWeek.length * 1000) / correctionCount) / 10,
        reportCount: inWeek.length,
        correctionCount,
        byType: [...byType.values()],
      },
    };
  });
}

/** B14 PATCH /prof/feedback-reports/{reportId} — Bearer(교수만). explanation은 CUSTOM일 때 학생 교정 기록에 보여요. */
function mockResolveFeedbackReport(reportId: number, input: ResolveInput) {
  return mockRequest('B14', () => {
    if (input.resolution === 'CUSTOM' && !input.correctedText) fail(400, 'INVALID_INPUT', '올바른 교정 문장을 입력해 주세요.');
    const found = getDemoState().feedback.find((item) => item.reportId === reportId);
    if (!found || found.status === 'RESOLVED') fail(409, 'ALREADY_RESOLVED', '이미 처리된 신고예요.');
    const custom = input.resolution === 'CUSTOM';
    updateDemoState((state) => ({ ...state, feedback: state.feedback.map((item) => item.reportId === reportId ? { ...item, status: 'RESOLVED', resolution: input.resolution, correctedText: custom ? input.correctedText : undefined, customExplanation: custom ? input.explanation?.trim() || undefined : undefined } : item) }));
    return { reportId, status: 'RESOLVED' as const, resolution: input.resolution };
  }, '신고를 처리했어요.');
}

/** B15 POST /prof/feedback-reports/{reportId}/reopen — Bearer(교수만). 학생 교정 기록 변경도 되돌립니다. */
function mockReopenFeedbackReport(reportId: number) {
  return mockRequest('B15', () => {
    const found = getDemoState().feedback.find((item) => item.reportId === reportId);
    if (!found || found.status !== 'RESOLVED') fail(409, 'REPORT_NOT_RESOLVED', '아직 처리하지 않은 신고예요.');
    updateDemoState((state) => ({ ...state, feedback: state.feedback.map((item) => item.reportId === reportId ? { ...item, status: 'OPEN', resolution: undefined, correctedText: undefined, customExplanation: undefined } : item) }));
    return { reportId, status: 'OPEN' as const, resolution: null };
  }, '신고 처리를 되돌렸어요.');
}

/** 서버의 customText를 화면이 쓰는 correctedText로 맞춥니다. 처리 전에는 resolution·customText가 null이에요. */
const normalizeReport = (report: FeedbackReport): FeedbackReport => ({ ...report, resolution: report.resolution ?? undefined, correctedText: report.customText ?? report.correctedText ?? undefined, customExplanation: report.customExplanation ?? undefined });

/** B13 — reportRate는 % 단위(0.8 = 0.8%)이고 교정이 없으면 null, week·sourcePage는 null일 수 있어요. */
export async function getFeedbackReports(filters: ListFilters = {}): Promise<FeedbackReports> {
  if (USE_MOCK) { const data = await mockFeedbackReports(filters); return { ...data, reports: data.reports.map(normalizeReport) }; }
  const sectionId = await resolveSectionId(filters.courseId ?? 1, filters.sectionId ?? 1);
  const courseId = await toRealCourseId(filters.courseId ?? 1);
  const load = (status: 'OPEN' | 'RESOLVED') => fetchRequest<FeedbackReports>({ method: 'GET', path: '/prof/feedback-reports', query: { courseId, sectionId, week: filters.week, status } });
  // 서버는 status를 안 보내면 OPEN만 돌려줘요. 화면은 확인 필요·처리 완료 탭을 한 응답으로 나누므로 둘 다 받아 합칩니다(counts는 status와 상관없이 같아요).
  let first: FeedbackReports; let second: FeedbackReports | null = null;
  try { if (filters.status) first = await load(filters.status); else [first, second] = await Promise.all([load('OPEN'), load('RESOLVED')]); }
  // 그 과목·분반에 없는 주차면 서버가 404를 줘요. 오류 화면 대신 신고가 없는 상태로 보여 줍니다.
  catch (error) { if (error instanceof ApiError && error.code === 404) return { counts: { open: 0, resolved: 0 }, reports: [], quality: { reportRate: null, reportCount: 0, correctionCount: 0, byType: [] } }; throw error; }
  const reports = [...first.reports, ...(second?.reports ?? [])].sort((a, b) => Date.parse(b.reportedAt) - Date.parse(a.reportedAt));
  return { ...first, reports: reports.map(normalizeReport) };
}
/** B14 PATCH /prof/feedback-reports/{reportId} — body: resolution, correctedText(CUSTOM 필수), explanation(선택, CUSTOM일 때 학생에게 보임) */
export function resolveFeedbackReport(reportId: number, input: ResolveInput) {
  if (USE_MOCK) return mockResolveFeedbackReport(reportId, input);
  if (input.resolution === 'CUSTOM' && !input.correctedText) return Promise.reject(new ApiError(400, 'INVALID_INPUT', '올바른 교정 문장을 입력해 주세요.'));
  const custom = input.resolution === 'CUSTOM';
  return fetchRequest<ReportState>({ method: 'PATCH', path: `/prof/feedback-reports/${reportId}`, body: { resolution: input.resolution, ...(custom ? { correctedText: input.correctedText, explanation: input.explanation?.trim() || undefined } : {}) } });
}
/** B15 POST /prof/feedback-reports/{reportId}/reopen */
export function reopenFeedbackReport(reportId: number) { return USE_MOCK ? mockReopenFeedbackReport(reportId) : fetchRequest<ReportState>({ method: 'POST', path: `/prof/feedback-reports/${reportId}/reopen` }); }
