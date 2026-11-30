import { ApiError, USE_MOCK, fetchRequest, mockRequest } from './client';
import { toRealCourseId } from './courseIds';
import { resolveSectionId } from './profCourses';
import type { ApiQuery, Dashboard } from './types';
import { createRelativeMockTimestamp } from './mockDate';
/** B12 GET /prof/dashboard?courseId=&sectionId=&week= — Bearer(교수만) */
const studentsByCourse = {
  1: [
    ['김*윤','2025****11',78,12,34,'관사·전치사'],
    ['박*은','2024****28',64,9,31,'주어 생략'],
    ['이*아','2025****04',52,7,29,'관사'],
    ['최*민','2024****56',41,6,18,'형용사 성 일치'],
    ['정*서','2025****72',88,14,12,'전치사'],
  ],
  2: [
    ['김*윤','2025****11',74,10,29,'과거형 시제'],
    ['박*은','2024****28',69,8,24,'문장 연결'],
    ['이*아','2025****04',58,7,27,'형용사 성·수 일치'],
    ['최*민','2024****56',46,5,19,'어순'],
    ['정*서','2025****72',81,11,15,'과거형 동사'],
  ],
  3: [
    ['김*윤','2025****11',71,11,26,'정중한 주문 표현'],
    ['박*은','2024****28',62,8,32,'가격 질문'],
    ['이*아','2025****04',55,7,23,'발음·강세'],
    ['최*민','2024****56',43,6,21,'응답 이어가기'],
    ['정*서','2025****72',84,13,14,'관사 선택'],
  ],
} as const;
const activitySchedule: Array<[number, string]> = [[0, '10:42'], [0, '09:18'], [1, '16:05'], [1, '14:32'], [5, '10:00']];
function mockDashboard(filters: ApiQuery = {}) {
  const courseId = Number(filters.courseId ?? 1) as 1 | 2 | 3;
  const sectionId = Number(filters.sectionId ?? 1);
  const students = sectionId === 1 ? studentsByCourse[courseId] ?? studentsByCourse[1] : [];
  return mockRequest<Dashboard>('B12', () => ({
    courseTitle: courseId === 2 ? '포르투갈어 읽기와 쓰기' : courseId === 3 ? '포르투갈어 회화' : '포르투갈어 문법',
    section: `${String(sectionId).padStart(2, '0')}분반`, week: filters.week ?? 3,
    startDate: '2026-11-17', endDate: '2026-11-23', studentCount: sectionId === 1 ? 48 : 32,
    kpi: { activeStudents: 41, avgProgress: 64, avgErrorRate: 22, openReports: 2 },
    students: students.map(([maskedName, maskedStudentNo, progress, practiceCount, errorRate, mainError], index) => ({ studentId: 101 + index, maskedName, maskedStudentNo, progress, practiceCount, errorRate, mainError, lastActiveAt: createRelativeMockTimestamp(...activitySchedule[index]) })),
  }));
}
/** B12 GET /prof/dashboard — avgProgress, avgErrorRate, errorRate, mainError, lastActiveAt은 null일 수 있어요. */
export async function getDashboard(filters: ApiQuery = {}): Promise<Dashboard | null> {
  if (USE_MOCK) return mockDashboard(filters);
  const sectionId = await resolveSectionId(filters.courseId ?? 1, filters.sectionId ?? 1);
  try { return await fetchRequest<Dashboard>({ method: 'GET', path: '/prof/dashboard', query: { courseId: await toRealCourseId(filters.courseId ?? 1), sectionId, week: filters.week } }); }
  // 그 과목·분반에 없는 주차면 서버가 404를 줘요. 오류 화면 대신 빈 현황으로 보여 줍니다.
  catch (error) { if (error instanceof ApiError && error.code === 404) return null; throw error; }
}