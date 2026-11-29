import { getDemoState } from '../lib/demoStore';
import { DEMO_WEEK_DATES } from './mockDate';
import { USE_MOCK, fail, fetchRequest, mockRequest } from './client';
import type { ExerciseTypes, ProfCourses } from './types';
/** A14 GET /prof/courses — Bearer(교수만) */
function mockProfessorCourses() { return mockRequest<ProfCourses>('A14', () => {
  const { scopes } = getDemoState();
  const defaultStatuses = ['DONE', 'DONE', 'IN_PROGRESS', 'SCHEDULED', 'DRAFT'] as const;
  return { courses: [1, 2, 3].map((courseId) => {
    const storedScopes = scopes.filter((scope) => scope.courseId === courseId && scope.sectionId === 1);
    const weeks = Array.from({ length: 15 }, (_, index) => {
      const week = index + 1;
      const status = defaultStatuses[index] ?? null;
      const stored = storedScopes.find((scope) => scope.week === week);
      const dates = stored ?? DEMO_WEEK_DATES[week];
      return { week, status: stored?.status ?? status, startDate: dates.startDate, endDate: dates.endDate };
    });
    return { courseId, title: ['포르투갈어 문법', '포르투갈어 읽기와 쓰기', '포르투갈어 회화'][courseId - 1], type: (['GRAMMAR', 'WRITING', 'SPEAKING'] as const)[courseId - 1], typeLabel: ['문법·문제 풀이', '작문·교정', '말하기'][courseId - 1], sections: [{ sectionId: 1, name: '01분반', studentCount: 48, classCode: ['PT-GRAM1', 'PT-WRITE1', 'PT-TALK1'][courseId - 1] }, { sectionId: 2, name: '02분반', studentCount: 0, classCode: ['PT-GRAM1', 'PT-WRITE1', 'PT-TALK1'][courseId - 1] }], weeks };
  }), current: { courseId: 1, sectionId: 1, week: 3 } };
}); }
/** A15 GET /prof/exercise-types?courseId= — Bearer(교수만) */
function mockExerciseTypes(courseId: number): Promise<ExerciseTypes> { return mockRequest('A15', () => {
  if (![1, 2, 3].includes(courseId)) fail(404, 'COURSE_NOT_FOUND', '담당하지 않는 과목이에요.');
  return { types: [
    { type: 'GRAMMAR', label: '문법', recommended: courseId === 1, formats: [['FORM_WRITE', '형태 쓰기'], ['FILL_BLANK', '빈칸 채우기'], ['FIX_PART', '한 부분 고치기'], ['REWRITE', '문장 바꾸기'], ['MULTIPLE_CHOICE', '객관식']].map(([format, label]) => ({ format, label })) },
    { type: 'READING_WRITING', label: '작문·독해', recommended: courseId === 2, formats: [['FIND_INFO', '핵심 정보 찾기'], ['FIND_PURPOSE', '글의 목적 파악'], ['WRITE_REQUIRED', '필수 정보를 담아 쓰기'], ['REPLY', '읽고 답장 쓰기'], ['MULTIPLE_CHOICE', '객관식']].map(([format, label]) => ({ format, label })) },
    { type: 'SPEAKING', label: '회화', recommended: courseId === 3, formats: [['LISTEN', '듣고 이해하기'], ['REPLY_LINE', '응답 한 줄 쓰기'], ['SPEAK', '직접 말하기'], ['READ_ALOUD', '소리 내어 읽기'], ['MULTIPLE_CHOICE', '객관식']].map(([format, label]) => ({ format, label })) },
  ] as ExerciseTypes['types'] };
}); }
/** A14 GET /prof/courses — weeks는 학기 전체 주차(1~16)이며 범위가 없는 주차는 status: null */
export function getProfessorCourses() { return USE_MOCK ? mockProfessorCourses() : fetchRequest<ProfCourses>({ method: 'GET', path: '/prof/courses' }); }
/** A15 GET /prof/exercise-types?courseId= */
export function getExerciseTypes(courseId: number): Promise<ExerciseTypes> { return USE_MOCK ? mockExerciseTypes(courseId) : fetchRequest<ExerciseTypes>({ method: 'GET', path: '/prof/exercise-types', query: { courseId } }); }

let sectionCache: { at: number; promise: Promise<ProfCourses> } | null = null;
function cachedProfCourses() {
  if (!sectionCache || Date.now() - sectionCache.at > 5 * 60_000) {
    const promise = fetchRequest<ProfCourses>({ method: 'GET', path: '/prof/courses' });
    sectionCache = { at: Date.now(), promise };
    promise.catch(() => { sectionCache = null; });
  }
  return sectionCache.promise;
}
/**
 * 화면의 분반 번호(01분반 = 1)를 서버의 실제 sectionId로 바꿉니다.
 * 서버는 과목마다 분반 id가 달라요(예: 문법 01분반 = 1, 읽기와 쓰기 01분반 = 2).
 * 해당 번호의 분반이 없으면 그 과목의 첫 분반을 씁니다.
 */
export async function resolveSectionId(courseId: number, sectionNumber = 1): Promise<number> {
  if (USE_MOCK) return sectionNumber;
  try {
    const course = (await cachedProfCourses()).courses.find((item) => item.courseId === courseId);
    const label = String(sectionNumber).padStart(2, '0');
    return (course?.sections.find((section) => section.name.startsWith(label)) ?? course?.sections[0])?.sectionId ?? sectionNumber;
  } catch { return sectionNumber; }
}