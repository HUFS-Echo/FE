import { fail, fetchRequest, request } from './client';
import { slotForType, toRealCourseId, toSlotCourseId } from './courseIds';
import { SUBJECTS, WEEK, WEEKS, type SubjectId } from '../config/learning';
import { getDemoState, updateDemoState } from '../lib/demoStore';
import type { HomeResponse, StudentCourses, WeeksResponse } from './types';
import { DEMO_WEEK_DATES } from './mockDate';
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
/** "29–30" → "PDF 29–30쪽" (이미 변환된 값은 그대로 둡니다) */
const displayPdfPages = (pages: string) => !pages || pages.startsWith('PDF') ? pages : `PDF ${pages}쪽`;
/** "2026-11-23" → "11.23(일)까지" */
function displayDueDate(date: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '');
  if (!match) return date;
  const day = WEEKDAYS[new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getDay()];
  return `${match[2]}.${match[3]}(${day})까지`;
}
const courses = () => SUBJECTS.map((subject, index) => {
  const disabled = (getDemoState().studentSettings.disabledCourseIds as number[] | undefined) ?? [];
  return { courseId: index + 1, title: subject.name, type: (['GRAMMAR', 'WRITING', 'SPEAKING'] as const)[index], typeLabel: subject.type, code: subject.course === 'PT-READ1' ? 'PT-WRITE1' : subject.course, professorName: '김교수', section: '01분반', currentScopeTitle: subject.rangeTitle, enrolled: !disabled.includes(index + 1) };
});
/** A12 GET /student/courses — Bearer(학생만) */
export function getStudentCourses() { return request<StudentCourses>('A12', () => ({ language: 'PT', level: 'A1', courses: courses() }), async () => {
  const data = await fetchRequest<StudentCourses>({ method: 'GET', path: '/student/courses' });
  // 화면은 과목을 1(문법)·2(읽기와 쓰기)·3(회화)로 부르므로, 서버 id를 과목 종류의 번호로 바꿉니다.
  return { ...data, courses: data.courses.map((course) => ({ ...course, courseId: slotForType(course.type) || course.courseId })) };
}); }
/** A13 DELETE /student/courses/{courseId} — Bearer(학생만) */
export function leaveCourse(courseId: number) { return request<null>('A13', () => { const course = courses().find((item) => item.courseId === courseId); if (!course) fail(404, 'COURSE_NOT_FOUND', '과목을 찾을 수 없어요.'); if (!course.enrolled) fail(409, 'COURSE_NOT_ENROLLED', '이미 연결 해제된 과목이에요.'); const disabled = (getDemoState().studentSettings.disabledCourseIds as number[] | undefined) ?? []; updateDemoState((state) => ({ ...state, studentSettings: { ...state.studentSettings, disabledCourseIds: [...new Set([...disabled, courseId])] } })); return null; }, async () => fetchRequest<null>({ method: 'DELETE', path: `/student/courses/${await toRealCourseId(courseId)}` }), '과목에서 나갔어요.'); }
/** B1 GET /student/courses/{courseId}/home — Bearer(학생만) */
export function getCourseHome(courseId: number) { return request<HomeResponse>('B1', () => {
  const course = courses().find((item) => item.courseId === courseId && item.enrolled);
  if (!course) fail(403, 'COURSE_NOT_ENROLLED', '연결되지 않은 과목이에요. 마이페이지에서 다시 연결해 주세요.');
  const subject = SUBJECTS[courseId - 1];
  return { week: WEEK.no, level: 'A1', greeting: { word: 'Olá', meaning: '안녕하세요' }, course: { courseId, title: course.title, typeLabel: course.typeLabel }, scope: { scopeId: courseId, title: subject.rangeTitle, pdfPages: subject.pdf, dueDate: subject.deadline }, practice: { type: course.type, targetId: WEEK.no * 10 + courseId } };
}, async () => {
  const data = await fetchRequest<HomeResponse>({ method: 'GET', path: `/student/courses/${await toRealCourseId(courseId)}/home` });
  return {
    ...data,
    course: { ...data.course, courseId: toSlotCourseId(data.course.courseId) },
    scope: data.scope ? { ...data.scope, pdfPages: displayPdfPages(data.scope.pdfPages), dueDate: displayDueDate(data.scope.dueDate) } : null,
    // 백엔드는 practice를 { type: 'LESSON', lessonId }로 내려줍니다. 화면 호환용 targetId는 주차 기반으로 채웁니다.
    practice: data.practice ? { ...data.practice, targetId: data.practice.targetId ?? data.week * 10 + courseId } : null,
  };
}); }
/** B2 GET /student/courses/{courseId}/weeks — Bearer(학생만) */
export function getCourseWeeks(courseId: number) { return request<WeeksResponse>('B2', () => {
  const course = courses().find((item) => item.courseId === courseId && item.enrolled);
  if (!course) fail(403, 'COURSE_NOT_ENROLLED', '연결되지 않은 과목이에요. 마이페이지에서 다시 연결해 주세요.');
  return { courseTitle: 'PORTUGUÊS A1', totalWeeks: WEEKS.length, currentWeek: WEEK.no, weeks: WEEKS.map((week) => ({ week: week.no, scopeId: week.no, title: week.range, startDate: DEMO_WEEK_DATES[week.no].startDate, endDate: DEMO_WEEK_DATES[week.no].endDate, pdfPages: week.pdf.replace(/^PDF /, ''), status: week.status === 'done' ? 'DONE' : week.status === 'active' ? 'IN_PROGRESS' : 'LOCKED', participation: week.participation, accuracy: week.accuracy, opensAt: week.openAt })) };
}, async () => {
  const data = await fetchRequest<WeeksResponse>({ method: 'GET', path: `/student/courses/${await toRealCourseId(courseId)}/weeks` });
  // 아직 범위가 없는 주차는 title·pdfPages가 null로 와요.
  return { ...data, weeks: data.weeks.map((week) => ({ ...week, title: week.title ?? '', pdfPages: week.pdfPages ?? '' })) };
}); }
export function getCourseIdFromLegacySubject(subject: SubjectId | 'reading') { return subject === 'reading' || subject === 'grammar' ? 1 : subject === 'writing' ? 2 : 3; }
