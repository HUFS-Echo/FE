import { useEffect, useRef, useState } from 'react';
import type { Session } from '../../lib/session';
import type { Course } from '../../api/types';
import { getStudentCourses, leaveCourse } from '../../api/studentCourses';
import { ApiEmptyState, ApiErrorState, ApiLoadingState, useApi } from '../../api/useApi';

type Props = {
  session: Session;
  /** 확인을 마치고 학생 홈으로 갑니다. */
  onDone: () => void;
  onToast: (message: string) => void;
};

const pad = (value: number) => String(value).padStart(2, '0');
const todayLabel = () => { const now = new Date(); return `${pad(now.getMonth() + 1)}.${pad(now.getDate())}`; };

/**
 * 회원가입 직후 한 번만 보여 주는 "수강 과목 확인" 화면(학생).
 * - 과목 목록: A12 GET /student/courses. enrolled: true는 체크된 상태로 시작합니다.
 * - 체크를 해제한 과목은 "맞아요, 시작할게요"를 누를 때 A13 DELETE /student/courses/{courseId}로 연결을 끊습니다.
 * - enrolled: false 과목은 다시 연결하는 API가 명세에 없어서, 목록 아래에 "연결 필요"로만 보여 주고 체크할 수 없게 둡니다.
 */
export function CourseConfirmScreen({ session, onDone, onToast }: Props) {
  const coursesApi = useApi(() => getStudentCourses(), [session.email]);
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  // 이미 연결을 끊은 과목: 저장 중 일부만 실패했을 때 다시 누르면 남은 과목만 처리합니다.
  const leftRef = useRef(new Set<number>());

  const courses = coursesApi.data?.courses ?? [];
  const enrolled = courses.filter((course) => course.enrolled);
  const disconnected = courses.filter((course) => !course.enrolled);

  useEffect(() => {
    if (!coursesApi.data) return;
    setChecked(Object.fromEntries(coursesApi.data.courses.map((course) => [course.courseId, course.enrolled])));
  }, [coursesApi.data]);

  const checkedCount = enrolled.filter((course) => checked[course.courseId]).length;
  const noneSelected = enrolled.length > 0 && checkedCount === 0;

  function toggle(courseId: number) {
    setSubmitError('');
    setChecked((current) => ({ ...current, [courseId]: !current[courseId] }));
  }

  async function confirm() {
    if (submitting || noneSelected) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      for (const course of enrolled) {
        if (checked[course.courseId] || leftRef.current.has(course.courseId)) continue;
        await leaveCourse(course.courseId);
        leftRef.current.add(course.courseId);
      }
      onDone();
    } catch (reason) {
      setSubmitError(reason instanceof Error && reason.message ? `과목 정보를 저장하지 못했어요. ${reason.message}` : '과목 정보를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
      setSubmitting(false);
    }
  }

  return (
    <section className="login course-confirm">
      <div className="login__panel">
        <div className="login__top">
          <span className="login__badge">HUFS ECHO</span>
          {/* 가입이 이미 끝났으므로 "첫 화면으로"는 숨깁니다. */}
        </div>

        <div className="login__card login__card--signup">
          <h1 className="login__title course-confirm__title">수강 과목 확인</h1>
          <p className="login__sub course-confirm__sub">
            {coursesApi.data ? `학사 정보에서 2026학년도 2학기 수강 과목 ${courses.length}개를 불러왔어요. 맞는지 확인해 주세요.` : '학사 정보에서 수강 과목을 불러오고 있어요.'}
          </p>
          <span className="course-confirm__pill">학사 연동 · {todayLabel()} 기준</span>

          <div className="course-confirm__state">
            {coursesApi.loading && !coursesApi.data && <ApiLoadingState label="과목을 불러오는 중…" />}
            {coursesApi.error && !coursesApi.data && <ApiErrorState error={coursesApi.error} onRetry={coursesApi.retry} />}
          </div>

          {coursesApi.data && courses.length === 0 && <>
            <div className="course-confirm__state"><ApiEmptyState message="학사 정보에서 불러온 수강 과목이 없어요." /></div>
            <button type="button" className="login__submit" onClick={onDone}>홈으로 가기<span aria-hidden="true">→</span></button>
          </>}

          {coursesApi.data && courses.length > 0 && <>
            <ul className="course-confirm__list" aria-label="수강 과목">
              {enrolled.map((course) => <li key={course.courseId}><CourseRow course={course} checked={Boolean(checked[course.courseId])} disabled={submitting} onToggle={() => toggle(course.courseId)} /></li>)}
              {disconnected.map((course) => <li key={course.courseId}><CourseRow course={course} checked={false} disabled disconnected onToggle={() => undefined} /></li>)}
            </ul>

            <p className="course-confirm__note">체크를 해제한 과목은 이 서비스에 표시되지 않아요. 수강 정정 후에는 다음 로그인 때 자동으로 다시 불러와요.</p>
            {noneSelected && <p className="login__error" role="alert">최소 한 과목은 선택해 주세요.</p>}

            <button type="button" className="login__submit" disabled={noneSelected || submitting || enrolled.length === 0} onClick={() => void confirm()}>
              {submitting ? '저장하는 중…' : '맞아요, 시작할게요'}<span aria-hidden="true">→</span>
            </button>
            {enrolled.length === 0 && <button type="button" className="course-confirm__home" onClick={onDone}>홈으로 가기</button>}
            {submitError && <p className="login__error" role="alert">{submitError}</p>}
          </>}

          <p className="course-confirm__more">
            과목이 빠졌나요?
            {/* TODO: 수업 코드 추가 API 명세 필요 */}
            <button type="button" onClick={() => onToast('수업 코드 추가는 준비 중이에요.')}>수업 코드로 추가</button>
          </p>
        </div>
      </div>
    </section>
  );
}

function CourseRow({ course, checked, disabled, disconnected = false, onToggle }: { course: Course; checked: boolean; disabled: boolean; disconnected?: boolean; onToggle: () => void }) {
  const meta = [course.typeLabel, course.professorName, course.section].filter(Boolean).join(' · ');
  return (
    <label className={`course-confirm__card${checked ? ' is-checked' : ''}${disconnected ? ' is-disconnected' : ''}`}>
      <input type="checkbox" className="course-confirm__input" checked={checked} disabled={disabled} onChange={onToggle} aria-describedby={disconnected ? `course-${course.courseId}-state` : undefined} />
      <span className="course-confirm__box" aria-hidden="true">
        <svg viewBox="0 0 16 16"><path d="m3.5 8.2 3 3 6-6.2" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </span>
      <span className="course-confirm__copy">
        <b>{course.title}</b>
        {meta && <small>{meta}</small>}
      </span>
      <span className="course-confirm__side">
        {disconnected && <span className="course-confirm__badge" id={`course-${course.courseId}-state`}>연결 필요</span>}
        <span className="course-confirm__code">{course.code}</span>
      </span>
    </label>
  );
}
