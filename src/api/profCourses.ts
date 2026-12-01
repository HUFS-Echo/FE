import { getDemoState } from '../lib/demoStore';
import { DEMO_WEEK_DATES } from './mockDate';
import { fail, fetchRequest, mockRequest, isMockActive } from './client';
import { slotForType, toRealCourseId } from './courseIds';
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
export async function getProfessorCourses(): Promise<ProfCourses> {
  if (isMockActive()) return mockProfessorCourses();
  const data = await fetchRequest<ProfCourses>({ method: 'GET', path: '/prof/courses' });
  // 화면은 과목을 1(문법)·2(읽기와 쓰기)·3(회화)로 부르므로, 서버 id를 과목 종류의 번호로 바꿉니다.
  const slotOf = new Map(data.courses.map((course) => [course.courseId, slotForType(course.type) || course.courseId]));
  // 화면은 분반을 "01분반 = 1"처럼 번호로 다룹니다. 서버의 분반 id는 과목마다 달라서 이름의 번호로 바꿔 줍니다.
  const sectionNumber = (section: { name: string }, index: number) => { const parsed = parseInt(section.name, 10); return Number.isFinite(parsed) && parsed > 0 ? parsed : index + 1; };
  const courses = data.courses.map((course) => ({ ...course, courseId: slotOf.get(course.courseId) ?? course.courseId, sections: course.sections.map((section, index) => ({ ...section, sectionId: sectionNumber(section, index) })) }));
  const raw = data.current;
  const rawCourse = raw ? data.courses.find((course) => course.courseId === raw.courseId) : undefined;
  const sectionIndex = raw && rawCourse ? rawCourse.sections.findIndex((section) => section.sectionId === raw.sectionId) : -1;
  // 담당 과목이 없으면 current가 null이고, 이번 주 주차가 없으면 week가 null일 수 있어요.
  const current = raw
    ? { courseId: slotOf.get(raw.courseId) ?? raw.courseId, sectionId: sectionIndex >= 0 && rawCourse ? sectionNumber(rawCourse.sections[sectionIndex], sectionIndex) : 1, week: raw.week ?? courses.find((course) => course.courseId === (slotOf.get(raw.courseId) ?? raw.courseId))?.weeks[0]?.week ?? 1 }
    : { courseId: courses[0]?.courseId ?? 1, sectionId: 1, week: courses[0]?.weeks[0]?.week ?? 1 };
  return { ...data, courses, current };
}
/** A15 GET /prof/exercise-types?courseId= */
export async function getExerciseTypes(courseId: number): Promise<ExerciseTypes> {
  if (isMockActive()) return mockExerciseTypes(courseId);
  return fetchRequest<ExerciseTypes>({ method: 'GET', path: '/prof/exercise-types', query: { courseId: await toRealCourseId(courseId) } });
}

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
  if (isMockActive()) return sectionNumber;
  try {
    const realCourseId = await toRealCourseId(courseId);
    const course = (await cachedProfCourses()).courses.find((item) => item.courseId === realCourseId);
    const label = String(sectionNumber).padStart(2, '0');
    return (course?.sections.find((section) => section.name.startsWith(label)) ?? course?.sections[0])?.sectionId ?? sectionNumber;
  } catch { return sectionNumber; }
}