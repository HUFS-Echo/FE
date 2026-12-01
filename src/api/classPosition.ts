// API 명세 미정 · mock 전용
// 학습 완료 화면 "반에서 나의 위치" 카드. 반 평균·내 정확도 API가 생기면 getClassPosition만 실제 호출로 바꾸고
// isSample: false를 돌려주면 화면의 "예시(목업) 데이터" 안내가 자동으로 사라집니다.
export type ClassPositionSubject = 'grammar' | 'writing' | 'speaking';
export type ClassPosition = {
  /** 예: "01분반" */
  section: string;
  /** 내 정확도(%) */
  myAccuracy: number;
  /** 반 평균 정확도(%) */
  classAverage: number;
  /** 카드 아래 한 줄 안내 */
  message: string;
  /** true면 예시 값(목업)이라 화면에 안내 문구를 함께 보여 줍니다. */
  isSample: boolean;
};

const SAMPLE: Record<ClassPositionSubject, Omit<ClassPosition, 'isSample'>> = {
  grammar: { section: '01분반', myAccuracy: 60, classAverage: 78, message: '관사의 성 일치에서 2문제를 놓쳤어요. 맞춤 연습을 풀면 반 평균에 가까워질 수 있어요.' },
  writing: { section: '01분반', myAccuracy: 82, classAverage: 74, message: '반 평균보다 8%p 높아요! 전치사 축약(a + a = à)만 한 번 더 확인하면 더 좋아져요.' },
  speaking: { section: '01분반', myAccuracy: 64, classAverage: 70, message: '형용사의 성·수 일치에서 놓친 문장이 있어요. 맞춤 연습을 풀면 반 평균에 가까워질 수 있어요.' },
};

/** 과목·주차별 반 위치. 지금은 API가 없어 mock·실서버 모드 모두 예시 값(isSample: true)을 돌려줍니다. */
export async function getClassPosition(subject: ClassPositionSubject, _week: number | null): Promise<ClassPosition> {
  return { ...SAMPLE[subject], isSample: true };
}
