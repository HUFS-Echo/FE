import { fail, fetchRequest, isMockActive, mockRequest } from './client';

/**
 * #58 GET /api/attempts/{attemptId}/class-position — 학습 완료 화면 "반에서 나의 위치". Bearer(학생, 본인 제출만)
 * 제출을 마친 attemptId로 부르면 이번 제출의 내 정확도와 같은 주차 문제 반 평균(동의 수강생의 첫 제출)을 돌려줘요.
 * 다른 학생의 이름·점수·인원수는 응답에 없어요.
 */
export type ClassPositionSubject = 'grammar' | 'writing' | 'speaking';
export type ClassPosition = {
  attemptId: string;
  /** ready: 주차 문제라 반과 비교 / not_lesson: 자유·맞춤 연습·복습(비교할 반 문제 없음) */
  status: 'ready' | 'not_lesson';
  courseId: number | null;
  sectionId: number | null;
  /** 예: "01분반". not_lesson이면 null */
  section: string | null;
  week: number | null;
  /** 이번 제출의 맞힌 문항 ÷ 전체 문항(%). 문항이 없으면 null */
  myAccuracy: number | null;
  /** 같은 주차 문제 반 평균(%). not_lesson·제출자 없음·첫 제출이 나 하나뿐이면 null */
  classAverage: number | null;
  weakestError: { errorCode: string; label: string; missed: number } | null;
  language: 'KO' | 'EN';
  /** 카드 아래 한 줄 안내(서버가 학생 언어로 만들어 줌) */
  message: string;
  /** 목 모드 예시 값이면 true(화면에 "예시(목업) 데이터" 안내를 함께 보여 줘요) */
  isSample: boolean;
};

// ───────────────────────── 목(mock) ─────────────────────────
// 목 모드에는 실제 attemptId가 없어서 학습 화면이 "mock-{과목}"을 넘겨줘요.
const SAMPLE: Record<ClassPositionSubject, { myAccuracy: number; classAverage: number; label: string; missed: number }> = {
  grammar: { myAccuracy: 60, classAverage: 78, label: '남성·여성 형태가 일치하지 않음', missed: 2 },
  writing: { myAccuracy: 82, classAverage: 74, label: '전치사 축약', missed: 1 },
  speaking: { myAccuracy: 64, classAverage: 70, label: '형용사 성·수 일치', missed: 1 },
};
/** 서버 message 규칙과 같은 방식으로 목 안내 문구를 만듭니다. */
function sampleMessage(myAccuracy: number, classAverage: number | null, weakest: { label: string; missed: number } | null) {
  const diff = classAverage == null ? null : myAccuracy - classAverage;
  const head = diff == null ? '' : diff >= 5 ? `반 평균보다 ${diff}%p 높아요! ` : diff <= -5 ? `반 평균보다 ${-diff}%p 낮아요. ` : '반 평균과 비슷해요. ';
  const tail = weakest ? `'${weakest.label}'에서 ${weakest.missed}문제를 놓쳤어요. 교정 기록에서 다시 확인해 보세요.` : '틀린 문제 없이 마쳤어요.';
  return head + tail;
}
function mockClassPosition(attemptId: string) { return mockRequest<ClassPosition>('#58', () => {
  const subject = (attemptId.replace(/^mock-/, '') as ClassPositionSubject);
  const sample = SAMPLE[subject] ?? SAMPLE.grammar;
  const weakest = { errorCode: 'sample', label: sample.label, missed: sample.missed };
  return { attemptId, status: 'ready', courseId: subject === 'writing' ? 2 : subject === 'speaking' ? 3 : 1, sectionId: 1, section: '01분반', week: 3, myAccuracy: sample.myAccuracy, classAverage: sample.classAverage, weakestError: weakest, language: 'KO', message: sampleMessage(sample.myAccuracy, sample.classAverage, weakest), isSample: true };
}); }

/** 제출을 마친 attemptId의 반 위치. 아직 제출 전이면 409 ATTEMPT_NOT_SUBMITTED, 내 제출이 아니면 404예요. */
export async function getClassPosition(attemptId: string | undefined): Promise<ClassPosition> {
  if (isMockActive()) return mockClassPosition(attemptId || 'mock-grammar');
  // 예전에 저장된 학습 완료 화면(새로고침 전 데이터)에는 attemptId가 없을 수 있어요. 그때는 카드를 숨깁니다.
  if (!attemptId || attemptId.startsWith('mock-')) fail(404, 'NOT_FOUND', '제출 정보를 찾을 수 없어요.');
  const data = await fetchRequest<Omit<ClassPosition, 'isSample'>>({ method: 'GET', path: `/api/attempts/${encodeURIComponent(attemptId)}/class-position` });
  return { ...data, isSample: false };
}
