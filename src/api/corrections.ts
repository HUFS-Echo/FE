import { CORRECTION_HISTORY } from '../config/learning';
import { getDemoState, updateDemoState } from '../lib/demoStore';
import { ApiError, USE_MOCK, fail, fetchRequest, request } from './client';
import { readSession } from '../lib/session';
import { toRealCourseId } from './courseIds';
import type { Correction, CorrectionList, FeedbackReportType } from './types';
import { createRelativeMockTimestamp } from './mockDate';

/** B8 GET /student/corrections?week=&courseId=&cursor=&size=20 — Bearer(학생만) */
const correctionSchedule: Array<[number, string]> = [[0, '10:42'], [0, '09:18'], [1, '16:05'], [1, '14:32']];
/** "3주차" → 3, 숫자가 없으면(예: "자유 연습") null */
const weekOf = (label: string): number | null => { const value = Number(label.replace(/\D/g, '')); return Number.isInteger(value) && value > 0 ? value : null; };
// 기록이 있는 주차 목록(자유 연습은 넣지 않아요).
const correctionWeeks = [...new Set(CORRECTION_HISTORY.map((item) => weekOf(item.week)).filter((week): week is number => week != null))].sort((a, b) => a - b);
const reportTypeLabels: Record<FeedbackReportType, string> = {
  OVER_CORRECTION: '과잉 교정',
  TERM_CONFUSION: '문법 용어 혼동',
  WRONG_CORRECTION: '틀린 교정',
  OTHER: '기타',
};
const courseIdBySubject = { grammar: 1, writing: 2, speaking: 3 } as const;

/**
 * 서버의 reviewStatus(AI_ERROR / CUSTOM / null)는 교수가 신고를 처리한 뒤에만 값이 생겨서,
 * 처리 전 신고는 구분할 수 없어요. 이 브라우저에서 신고한 교정 id는 따로 기억해 둡니다.
 */
const REPORTED_KEY = 'hufs-echo.reported-corrections.v1';
function readReportedIds(): number[] {
  try { return (JSON.parse(localStorage.getItem(REPORTED_KEY) ?? '{}') as Record<string, number[]>)[readSession()?.email ?? ''] ?? []; } catch { return []; }
}
function rememberReported(correctionId: number) {
  try {
    const all = JSON.parse(localStorage.getItem(REPORTED_KEY) ?? '{}') as Record<string, number[]>;
    const email = readSession()?.email ?? '';
    all[email] = [...new Set([...(all[email] ?? []), correctionId])];
    localStorage.setItem(REPORTED_KEY, JSON.stringify(all));
  } catch { /* 저장소를 쓸 수 없는 환경 */ }
}
const isReported = (item: Correction, reportedIds: number[]) => !!item.reviewStatus || reportedIds.includes(item.correctionId);
const MAX_CORRECTION_PAGES = 20;
async function fetchAllCorrections(filters: CorrectionFilters): Promise<CorrectionList> {
  let cursor = filters.cursor;
  const courseId = filters.courseId === undefined ? undefined : await toRealCourseId(filters.courseId);
  let merged: CorrectionList | undefined;
  // size는 1~100(기본 20). 첫 페이지를 조회하면 서버가 그 과목(courseId 없으면 전체)의 안 본 교정을 본 것으로 표시해요.
  const size = Math.min(100, Math.max(1, Math.floor(filters.size ?? 20)));
  for (let page = 0; page < MAX_CORRECTION_PAGES; page += 1) {
    const data: CorrectionList = await fetchRequest<CorrectionList>({ method: 'GET', path: '/student/corrections', query: { courseId, week: filters.week, cursor, size } });
    // newCount·weeks는 첫 페이지 값을 씁니다(첫 페이지를 조회하면 서버가 새 교정을 본 것으로 표시해서, 뒤 페이지의 newCount는 0이에요).
    merged = merged ? { ...merged, items: [...merged.items, ...data.items], nextCursor: data.nextCursor } : data;
    if (!data.nextCursor || filters.firstPageOnly) break;
    cursor = data.nextCursor;
  }
  const data = merged as CorrectionList;
  const reportedIds = readReportedIds();
  return { ...data, weeks: data.weeks ?? [], items: data.items.map((item: Correction) => ({ ...item, reported: isReported(item, reportedIds) })) };
}
/** firstPageOnly: 첫 페이지만 받습니다(사이드바 '새 교정' 배지처럼 건수만 필요할 때). */
/** freeOnly: 자유 연습(week가 null)에서 나온 교정만 */
type CorrectionFilters = { week?: number; courseId?: number; cursor?: string; size?: number; firstPageOnly?: boolean; freeOnly?: boolean };
export function getCorrections(filters: CorrectionFilters = {}) {
  return request<CorrectionList>('B8', () => {
    const feedback = getDemoState().feedback;
    const items = CORRECTION_HISTORY.map((item, index) => {
      const correctionId = index + 1;
      const week = weekOf(item.week);
      const report = feedback.find((entry) => entry.correctionId === correctionId);
      // 교수가 처리한 신고만 reviewStatus로 보이고(AI 교정이 맞다고 한 경우는 null), CUSTOM이면 교정·설명이 교수가 쓴 내용으로 바뀝니다.
      const resolved = report?.status === 'RESOLVED' ? report : undefined;
      const custom = resolved?.resolution === 'CUSTOM';
      return {
        correctionId,
        week,
        tag: item.tag,
        original: item.original,
        corrected: custom && resolved?.correctedText ? resolved.correctedText : item.corrected,
        explanation: custom ? resolved?.customExplanation ?? item.explanation : item.explanation,
        reviewStatus: resolved?.resolution === 'AI_ERROR' ? 'AI_ERROR' : custom ? 'CUSTOM' : null,
        createdAt: createRelativeMockTimestamp(...(correctionSchedule[index] ?? [index + 1, '10:40'])),
        courseId: courseIdBySubject[item.subject],
        courseTitle: item.subject === 'grammar' ? '포르투갈어 문법' : item.subject === 'writing' ? '포르투갈어 읽기와 쓰기' : '포르투갈어 회화',
        repeatCount: item.repeat,
        // 목: 틀렸던 문제 정보(B8 프론트 제안 필드)와 "이미 신고함" 예시 상태
        ...(item.questionType ? { questionType: item.questionType } : {}),
        ...(item.instruction ? { instruction: item.instruction } : {}),
        ...(item.prompt ? { prompt: item.prompt } : {}),
        reported: Boolean(report) || Boolean(item.reported),
      };
    }).filter((item) => (filters.freeOnly ? item.week === null : !filters.week || item.week === filters.week) && (!filters.courseId || item.courseId === filters.courseId));
    return { weeks: correctionWeeks, items, nextCursor: null };
  }, async () => {
    if (!filters.freeOnly) return fetchAllCorrections(filters);
    // 프론트 제안: B8에 자유 연습만 불러오는 필터(week=free 등) 요청
    // 지금은 week 없이 불러온 뒤 week가 null인 교정만 남겨요.
    const { freeOnly: _freeOnly, ...rest } = filters;
    const data = await fetchAllCorrections({ ...rest, week: undefined });
    return { ...data, items: data.items.filter((item) => item.week === null) };
  });
}

/** B11 POST /corrections/{correctionId}/reports — Bearer(학생만) */
export function reportCorrection(correctionId: number, input: { type: FeedbackReportType; comment: string }) {
  // 서버는 코멘트를 500자까지 받아요(넘으면 400).
  if (!USE_MOCK && input.comment.length > 500) return Promise.reject(new ApiError(400, 'INVALID_INPUT', '코멘트는 500자까지 쓸 수 있어요.'));
  return request<{ reportId: number; status: 'OPEN' }>('B11', () => {
    const correction = CORRECTION_HISTORY[correctionId - 1];
    if (!correction) fail(404, 'CORRECTION_NOT_FOUND', '신고할 교정을 찾을 수 없어요.');
    const currentState = getDemoState();
    if (correction.reported || currentState.feedback.some((report) => report.correctionId === correctionId)) {
      fail(409, 'ALREADY_REPORTED', '이미 신고한 교정이에요.');
    }
    const reportId = Math.max(30, ...currentState.feedback.map((report) => report.reportId)) + 1;
    const week = weekOf(correction.week);
    updateDemoState((state) => ({
      ...state,
      feedback: [{
        reportId,
        correctionId,
        courseId: courseIdBySubject[correction.subject],
        sectionId: 1,
        type: input.type,
        typeLabel: reportTypeLabels[input.type],
        reportedAt: new Date().toISOString(),
        week,
        // Current correction-history mock entries are all from the week-3 material.
        sourcePage: 29,
        student: { maskedName: '한*린', maskedStudentNo: '2025****56' },
        studentSentence: correction.original,
        aiCorrection: correction.corrected,
        aiExplanation: correction.explanation,
        comment: input.comment,
        status: 'OPEN',
      }, ...state.feedback],
    }));
    return { reportId, status: 'OPEN' as const };
  }, async () => {
    try {
      const data = await fetchRequest<{ reportId: number; status?: string }>({ method: 'POST', path: `/corrections/${correctionId}/reports`, body: { type: input.type, comment: input.comment } });
      rememberReported(correctionId);
      return { reportId: data.reportId, status: 'OPEN' as const };
    } catch (error) {
      if (error instanceof ApiError && error.errorCode === 'ALREADY_REPORTED') rememberReported(correctionId);
      throw error;
    }
  }, '신고가 접수됐어요.');
}
