import { readSession } from '../lib/session';
import { USE_MOCK, fetchRequest } from './client';

/**
 * 화면은 과목을 1(문법)·2(읽기와 쓰기)·3(회화)로 부릅니다(과목 종류 슬롯).
 * 서버의 실제 courseId는 과목 목록(`GET /student/courses`, `GET /prof/courses`)의 `type`으로 찾아서,
 * 요청을 보낼 때는 실제 id로, 응답을 받을 때는 슬롯으로 바꿉니다. 서버 id가 1, 2, 3이 아니어도 동작해요.
 */
const SLOT_BY_TYPE: Record<string, number> = { GRAMMAR: 1, WRITING: 2, SPEAKING: 3 };
type CourseMap = { key: string; realBySlot: Record<number, number>; slotByReal: Record<number, number> };
let loaded: CourseMap | null = null;
let loading: { key: string; promise: Promise<CourseMap> } | null = null;

const currentKey = () => { const session = readSession(); return session ? `${session.role}:${session.email}` : ''; };
/** 과목 종류 → 슬롯(1/2/3). 모르는 종류는 0 */
export const slotForType = (type: string | null | undefined) => SLOT_BY_TYPE[type ?? ''] ?? 0;

/** 로그인한 계정의 과목 목록으로 슬롯 ↔ 실제 id 표를 만듭니다(계정이 바뀌면 다시 만듭니다). */
export async function ensureCourseMap(): Promise<CourseMap> {
  const key = currentKey();
  if (loaded && loaded.key === key) return loaded;
  if (!loading || loading.key !== key) {
    const path = readSession()?.role === 'PROFESSOR' ? '/prof/courses' : '/student/courses';
    const promise: Promise<CourseMap> = fetchRequest<{ courses: Array<{ courseId: number; type: string }> }>({ method: 'GET', path })
      .then((data) => {
        const map: CourseMap = { key, realBySlot: {}, slotByReal: {} };
        data.courses.forEach((course) => { const slot = slotForType(course.type); if (slot) { map.realBySlot[slot] = course.courseId; map.slotByReal[course.courseId] = slot; } });
        loaded = map;
        return map;
      })
      .finally(() => { if (loading?.promise === promise) loading = null; });
    loading = { key, promise };
  }
  return loading.promise;
}

/** 슬롯(1/2/3) → 서버의 실제 courseId. 목 모드이거나 찾지 못하면 그대로 돌려줍니다. */
export async function toRealCourseId(slot: number): Promise<number> {
  if (USE_MOCK) return slot;
  try { return (await ensureCourseMap()).realBySlot[slot] ?? slot; } catch { return slot; }
}
/** 서버의 실제 courseId → 슬롯. 표가 아직 없으면 그대로 돌려줍니다. */
export function toSlotCourseId(real: number): number { return loaded?.slotByReal[real] ?? real; }
