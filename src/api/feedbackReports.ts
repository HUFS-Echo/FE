import { getDemoState, updateDemoState } from '../lib/demoStore';
import { ApiError, USE_MOCK, fail, fetchRequest, mockRequest } from './client';
import { toRealCourseId } from './courseIds';
import { resolveSectionId } from './profCourses';
import type { ApiQuery, FeedbackReport, FeedbackReports } from './types';

/** B13 GET /prof/feedback-reports?courseId=&sectionId=&week=&status=OPEN|RESOLVED — Bearer(교수만) */
function mockFeedbackReports(filters: ApiQuery & { status?: 'OPEN' | 'RESOLVED' } = {}) {
  return mockRequest<FeedbackReports>('B13', () => {
    const reports = getDemoState().feedback
      .filter((item) => (!filters.courseId || item.courseId === filters.courseId)
        && (!filters.sectionId || item.sectionId === filters.sectionId)
        && (!filters.status || item.status === filters.status)
        && (!filters.week || item.week === filters.week))
      .sort((a, b) => Date.parse(b.reportedAt) - Date.parse(a.reportedAt))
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
        correctedText: item.correctedText,
      }));
    const byType = new Map<string, number>();
    reports.forEach((item) => byType.set(item.typeLabel, (byType.get(item.typeLabel) ?? 0) + 1));
    return {
      counts: {
        open: reports.filter((item) => item.status === 'OPEN').length,
        resolved: reports.filter((item) => item.status === 'RESOLVED').length,
      },
      reports,
      quality: {
        reportRate: 0.8,
        reportCount: reports.length,
        correctionCount: 386,
        byType: [...byType].map(([typeLabel, count]) => ({ typeLabel, count })),
      },
    };
  });
}

/** B14 PATCH /prof/feedback-reports/{reportId} — Bearer(교수만) */
function mockResolveFeedbackReport(reportId: number, input: { resolution: 'AI_CORRECT' | 'AI_ERROR' | 'CUSTOM'; correctedText?: string; explanation?: string }) {
  return mockRequest('B14', () => {
    if (input.resolution === 'CUSTOM' && !input.correctedText) fail(400, 'INVALID_INPUT', '올바른 교정 문장을 입력해 주세요.');
    const found = getDemoState().feedback.find((item) => item.reportId === reportId);
    if (!found || found.status === 'RESOLVED') fail(409, 'ALREADY_RESOLVED', '이미 처리된 신고예요.');
    updateDemoState((state) => ({ ...state, feedback: state.feedback.map((item) => item.reportId === reportId ? { ...item, status: 'RESOLVED', resolution: input.resolution, correctedText: input.resolution === 'CUSTOM' ? input.correctedText : undefined, aiCorrection: input.resolution === 'CUSTOM' ? input.correctedText ?? item.aiCorrection : item.aiCorrection, aiExplanation: input.explanation ?? item.aiExplanation } : item) }));
    return { reportId, status: 'RESOLVED' as const, resolution: input.resolution };
  }, '신고를 처리했어요.');
}

/** B15 POST /prof/feedback-reports/{reportId}/reopen — Bearer(교수만) */
function mockReopenFeedbackReport(reportId: number) {
  return mockRequest('B15', () => {
    const found = getDemoState().feedback.find((item) => item.reportId === reportId);
    if (!found || found.status !== 'RESOLVED') fail(409, 'REPORT_NOT_RESOLVED', '아직 처리하지 않은 신고예요.');
    updateDemoState((state) => ({ ...state, feedback: state.feedback.map((item) => item.reportId === reportId ? { ...item, status: 'OPEN', resolution: undefined, correctedText: undefined } : item) }));
    return { reportId, status: 'OPEN' as const, resolution: null };
  }, '신고 처리를 되돌렸어요.');
}
type ResolveInput = { resolution: 'AI_CORRECT' | 'AI_ERROR' | 'CUSTOM'; correctedText?: string; explanation?: string };
type ReportState = { reportId: number; status: string; resolution: string | null };
/** 서버의 customText·customExplanation을 화면이 쓰는 correctedText로 맞춥니다. */
const normalizeReport = (report: FeedbackReport): FeedbackReport => ({ ...report, resolution: report.resolution ?? undefined, correctedText: report.customText ?? report.correctedText ?? undefined }); // 서버는 처리 전 resolution/customText를 null로 줍니다.
/** B13 GET /prof/feedback-reports — reportRate는 % 단위(0.8 = 0.8%), week·sourcePage는 null일 수 있어요. */
export async function getFeedbackReports(filters: ApiQuery & { status?: 'OPEN' | 'RESOLVED' } = {}): Promise<FeedbackReports> {
  if (USE_MOCK) return mockFeedbackReports(filters);
  const sectionId = await resolveSectionId(filters.courseId ?? 1, filters.sectionId ?? 1);
  const courseId = await toRealCourseId(filters.courseId ?? 1);
  const load = (status: 'OPEN' | 'RESOLVED') => fetchRequest<FeedbackReports>({ method: 'GET', path: '/prof/feedback-reports', query: { courseId, sectionId, week: filters.week, status } });
  // 서버는 status를 안 보내면 OPEN만 돌려줘요. 화면은 확인 필요·처리 완료 탭을 한 응답으로 나누므로 둘 다 받아 합칩니다.
  let first: FeedbackReports; let second: FeedbackReports | null = null;
  try { if (filters.status) first = await load(filters.status); else [first, second] = await Promise.all([load('OPEN'), load('RESOLVED')]); }
  // 그 과목·분반에 없는 주차면 서버가 404를 줘요. 오류 화면 대신 신고가 없는 상태로 보여 줍니다.
  catch (error) { if (error instanceof ApiError && error.code === 404) return { counts: { open: 0, resolved: 0 }, reports: [], quality: { reportRate: 0, reportCount: 0, correctionCount: 0, byType: [] } }; throw error; }
  const reports = [...first.reports, ...(second?.reports ?? [])].sort((a, b) => Date.parse(b.reportedAt) - Date.parse(a.reportedAt));
  // 신고가 없으면 reportRate가 null로 와요.
  return { ...first, reports: reports.map(normalizeReport), quality: { ...first.quality, reportRate: first.quality?.reportRate ?? 0 } };
}
/** B14 PATCH /prof/feedback-reports/{reportId} */
export function resolveFeedbackReport(reportId: number, input: ResolveInput) {
  if (USE_MOCK) return mockResolveFeedbackReport(reportId, input);
  if (input.resolution === 'CUSTOM' && !input.correctedText) return Promise.reject(new ApiError(400, 'INVALID_INPUT', '올바른 교정 문장을 입력해 주세요.'));
  return fetchRequest<ReportState>({ method: 'PATCH', path: `/prof/feedback-reports/${reportId}`, body: { resolution: input.resolution, correctedText: input.correctedText, explanation: input.explanation } });
}
/** B15 POST /prof/feedback-reports/{reportId}/reopen */
export function reopenFeedbackReport(reportId: number) { return USE_MOCK ? mockReopenFeedbackReport(reportId) : fetchRequest<ReportState>({ method: 'POST', path: `/prof/feedback-reports/${reportId}/reopen` }); }