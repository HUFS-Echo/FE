export type Role = 'STUDENT' | 'PROFESSOR';
export type CourseType = 'GRAMMAR' | 'WRITING' | 'SPEAKING';
export type ExerciseType = 'GRAMMAR' | 'READING_WRITING' | 'SPEAKING';
export type ScopeStatus = 'DONE' | 'IN_PROGRESS' | 'SCHEDULED' | 'DRAFT' | 'LOCKED';
export type AnswerType = 'TEXT' | 'CHOICE' | 'AUDIO';
export type QuestionFormat = 'FORM_WRITE' | 'FILL_BLANK' | 'FIX_PART' | 'REWRITE' | 'MULTIPLE_CHOICE' | 'FIND_INFO' | 'FIND_PURPOSE' | 'WRITE_REQUIRED' | 'REPLY' | 'LISTEN' | 'REPLY_LINE' | 'SPEAK' | 'READ_ALOUD';
export type ApiEnvelope<T> = { success: boolean; code: number; message: string; data: T | null; error_code?: string | null };
export type ApiResult<T> = T;
export type ApiQuery = { courseId?: number; sectionId?: number; week?: number; /** #56 오류 유형 개수(1~20, 기본 10) */ limit?: number };
export type LoginRequest = { role: Role; emailId: string; password: string };
export type LoginResponse = { userId: number; role: Role; name: string; accessToken: string };
export type SignupRequest = { role: Role; name: string; emailId: string; studentId?: string | null; professorId?: string | null; department: string; language?: 'KO' | 'EN'; password: string; passwordConfirm: string };
export type SignupResponse = { userId: number; role: Role; accessToken: string };
export type UserProfile = { userId: number; role: Role; name: string; email: string; studentId?: string; professorId?: string; department: string; year?: string; room?: string; emailVerified?: boolean; language?: 'KO' | 'EN'; setupComplete: boolean };
export type UserPatch = Partial<Pick<UserProfile, 'name' | 'department' | 'year' | 'room' | 'language'>>;
export type Course = { courseId: number; title: string; type: CourseType; typeLabel: string; code: string; professorName?: string; section?: string; currentScopeTitle?: string; enrolled: boolean };
export type StudentCourses = { language: string; level: string; courses: Course[] };
export type ProfCourse = { courseId: number; title: string; type: CourseType; typeLabel: string; sections: Array<{ sectionId: number; name: string; studentCount: number; /** 프론트 제안: 교수 프로필에 현재 표시 중인 수업 코드를 연결합니다. */ classCode?: string }>; weeks: Array<{ week: number; status: ScopeStatus | null; startDate?: string; endDate?: string }> };
export type ProfCourses = { courses: ProfCourse[]; current: { courseId: number; sectionId: number; week: number } };
export type Question = { questionId: number; /** 서버 문항 id(예: "question-1"). 제출 multipart의 필드 이름으로 씁니다. */ itemId?: string; /** answerType이 CHOICE일 때 choices와 같은 순서의 선택지 id(제출은 id로 보냅니다). */ choiceIds?: string[]; format: QuestionFormat; sentence: string; answer: string; choices?: string[] | null; sourcePage?: number; /** 프론트 제안: 학습 화면에 맞춘 문항별 지시문입니다. */ instruction?: string; /** 프론트 제안: A21/A22/A24 생성 응답에 추가가 필요한 해설입니다. */ explanation?: string; /** 프론트 제안: 기존 학생 화면에서 사용하던 형식 라벨입니다. */ typeLabel?: string; /** 실제 제시 문장입니다. */ prompt?: string | null; /** 문장 내용과 분리된 제시 방식입니다. */ promptType?: 'audio' | 'boo' | 'sentence' | 'reading' | null; answerType?: AnswerType; audioUrl?: string | null } & QuestionEditFields;
/** 프론트 제안: 문항 수정 API에 포함 요청 — 교수 문항 수정 팝업의 유형별 칸(A24/A21 명세에 없음) */
export type QuestionEditFields = {
  /** 서버 AI 출제 문항의 원본과 칸 위치. 있으면 문항 수정·다시 만들기를 서버 API로 합니다(목 문항에는 없어요). */
  draft?: import('./exerciseItems').DraftMeta;
  /** 화면이 쓰는 문항 유형. 서버 format과 별개로 목 저장에서 유형을 지키려고 둡니다. */
  editFormat?: QuestionFormat;
  passage?: string;
  question?: string;
  acceptedAnswers?: Array<{ text: string; partial?: boolean }>;
  accentPartial?: boolean;
  mustInclude?: string[];
  rubric?: string;
  exampleAnswer?: string;
  pronunciationWords?: string[];
  recordLimitSec?: number;
  audioText?: string;
};
export type Correction = { correctionId: number; /** 자유 연습에서 나온 교정은 null입니다. */ week: number | null; tag: string; original: string; corrected: string; explanation: string; createdAt: string; /** 교수 처리 결과(미확인/AI 맞음/AI 오류/교수 수정 등). */ reviewStatus?: string | null; /** 프론트 제안: 맞춤 문제 유형을 위해 B8에 포함할 과목 식별자입니다. */ courseId?: number; /** 프론트 제안: 맞춤 연습에 표시할 과목명입니다. */ courseTitle?: string; /** 프론트 제안: 맞춤 문제 난이도에 사용할 오류 반복 횟수입니다. */ repeatCount?: number; /** mock 전용: B8 명세에 없는 신고 여부를 demoStore에서 계산합니다. */ reported?: boolean; /** 틀렸던 문제 형식 코드(FORMAT_LABELS로 화면 이름). 문제를 찾을 수 없으면 null */ questionType?: QuestionFormat | null; /** 틀렸던 문제의 지시문(한국어). 없으면 null */ instruction?: string | null; /** 틀렸던 문제의 제시 문장(포르투갈어 또는 한국어). 200자가 넘으면 잘리고 '…'로 끝나요. 없으면 null */ prompt?: string | null };
export type MockResponse<T> = { message: string; data: T };
export type ErrorPayload = { code: number; error_code: string; message: string };

export type HomeResponse = { week: number; level: string; greeting: { word: string; meaning: string }; course: { courseId: number; title: string; typeLabel: string }; scope: { scopeId: number; title: string; pdfPages: string; dueDate: string } | null; /** 백엔드는 practice를 { type: 'LESSON', lessonId }로 내려줍니다. targetId는 목/화면 호환용입니다. */ practice: { type: CourseType | 'LESSON'; targetId: number; lessonId?: string } | null };

export type WeeksResponse = { courseTitle: string; totalWeeks: number; currentWeek: number; weeks: Array<{ week: number; scopeId: number | null; lessonId?: string | null; title: string; startDate: string; endDate: string; pdfPages: string; status: ScopeStatus; participation?: number; accuracy?: number; opensAt?: string }> };
/** setId는 서버에서는 lessonId(문자열)이고, 목에서는 숫자입니다. attemptId는 서버 풀이 시도 id입니다. */
export type PracticeSet = { setId: number | string; attemptId?: string; title: string; /** 자유 연습은 null */ week: number | null; mode?: string; purpose?: string; textbook?: { materialId: number; title: string; page: number; pageImageUrl?: string | null }; currentIndex: number; questions: Question[]; /** 이미 제출한 주차를 다시 열면 채점 결과가 함께 옵니다. */ submitted?: SubmitResponse | null };
export type SubmitResponse = { results: Array<{ questionId: number; number: number; format: QuestionFormat; formatLabel: string; myAnswer: string; correct: boolean; /** 채점 불가(correct: null)인 문항 */ unassessed?: boolean; answer: string; explanation: string; /** 프론트 제안: 피드백 카드의 한 줄 요약(목에서만 채워요) */ feedback?: string }>; summary: { correctCount: number; total: number; elapsedMinutes: number }; /** 이번 제출의 교정 목록(학습 완료 화면 "오늘 고친 문장"). 서버가 틀린 문항에서 만들고, 목 데이터에는 없어요. */ corrections?: Array<{ correctionId: number; itemId: string; tag: string; original: string; corrected: string; explanation: string }> };
export type PracticeSummary = { subject: CourseType; eyebrow?: string; title: string; message: string; stats: Array<{ label: string; value: number | string; suffix?: string }>; corrections: Array<{ tag?: string; original: string; corrected: string }> };
export type CorrectionList = { weeks: number[]; /** 자유 연습 교정이 하나라도 있으면 true('자유 연습' 탭 표시 여부, courseId를 보내면 그 과목 기준) */ hasFreePractice?: boolean; /** 아직 보지 않은 교정 수 */ newCount?: number; items: Correction[]; nextCursor: string | null };
export type CustomPracticeQuestion = { questionId: number; tag: string; courseTitle: string; repeatCount: number; instruction: string; sentence: string; /** 프론트 제안: 명세에 없음 */ choices: string[]; /** 프론트 제안: 명세에 없음 */ explanation: string; /** 프론트 제안: 보기 중 정답(없으면 choices[0]) */ answer?: string; /** 프론트 제안(선택): 이 문제를 만든 교정 기록 */ correctionId?: number };
export type CustomPractice = { practiceId: number; questions: CustomPracticeQuestion[]; /** 프론트 제안: 주차 맞춤 연습이면 그 주차, 자유 연습 맞춤 연습이면 'free'(B9 body의 week) */ week?: number | 'free' | null };
export type CustomAnswerResult = { correct: boolean; correctAnswer: string; isLast: boolean; result: { correctCount: number; total: number } | null; /** 프론트 제안: 명세에 없음 */ explanation?: string };
export type LearningScope = { scopeId: number; courseId: number; sectionId: number; week: number; materialId: number; startPage: number; endPage: number; title: string; exerciseType: ExerciseType; questions: Question[]; status: ScopeStatus; updatedAt: string; /** 게시 기간 "YYYY-MM-DD". PUT에서 빼면 서버가 기존 기간을 유지합니다. */ startDate?: string; endDate?: string };
export type ScopeList = { summary: { published: number; scheduledOrDraft: number; avgParticipation: number }; studentCount: number; scopes: Array<{ scopeId: number; week: number; startDate: string; endDate: string; pdfPages: string; title: string; status: ScopeStatus; participants: number | null; accuracy: number | null }> };
export type ExerciseTypes = { types: Array<{ type: ExerciseType; /** AI 문제 생성(POST /prof/scopes/ai/exercises)의 mode 값 */ mode?: string; label: string; recommended: boolean; formats: Array<{ format: QuestionFormat | string; templateId?: string; label: string }> }> };
export type Material = { materialId: number; fileName: string; pageCount: number; usedScopeCount?: number; fileUrl?: string; uploadedAt?: string; lastUsedAt?: string };
export type FeedbackReportType = 'OVER_CORRECTION' | 'TERM_CONFUSION' | 'WRONG_CORRECTION' | 'OTHER';
export type FeedbackResolution = 'AI_CORRECT' | 'AI_ERROR' | 'CUSTOM';
export type FeedbackReport = { reportId: number; type: FeedbackReportType; typeLabel: string; reportedAt: string; week: number | null; sourcePage: number | null; student: { maskedName: string; maskedStudentNo: string }; studentSentence: string; aiCorrection: string; aiExplanation: string; comment: string; status: 'OPEN' | 'RESOLVED'; resolution?: FeedbackResolution; correctedText?: string; /** 교수 교정문과 설명(서버 필드명) */ customText?: string | null; customExplanation?: string | null };
export type FeedbackReports = { courseId?: number; sectionId?: number; /** 선택한 주차. 분반에 주차가 하나도 없으면 null */ week?: number | null; /** 탭 건수(status와 상관없이 그 주차 기준) */ counts: { open: number; resolved: number }; reports: FeedbackReport[]; quality: { /** 교정이 없으면 null */ reportRate: number | null; reportCount: number; correctionCount: number; byType: Array<{ type?: string; typeLabel: string; count: number }> } };
export type Dashboard = { /** 화면에서 과목·분반 선택 상태를 유지하는 용도 */ courseId?: number; sectionId?: number; courseTitle: string; section: string; /** 분반에 주차가 하나도 없으면 week·startDate·endDate가 null */ week: number | null; startDate: string | null; endDate: string | null; studentCount: number; kpi: { activeStudents: number; avgProgress: number | null; avgErrorRate: number | null; openReports: number }; students: Array<{ studentId: number; maskedName: string; maskedStudentNo: string; progress: number; practiceCount: number; errorRate: number | null; mainError: string | null; lastActiveAt: string | null }> };
export type Insights = { headline: string; body: string; generatedAt: string };
/** #56 GET /prof/reports/errors — 오류 유형 상세 */
export type ErrorReport = {
  courseId: number; courseTitle: string; sectionId: number; section: string;
  /** 분반에 주차가 없으면 null */ week: number | null; startDate: string | null; endDate: string | null;
  /** 그 주차에 제출한 학생 수(비율의 분모) */ submittedStudents: number;
  errors: Array<{ rank: number; errorCode: string; label: string; studentCount: number; /** 제출 학생이 없으면 null */ rate: number | null; count: number; /** 학생 답이 모두 비어 있으면 null */ example: { original: string; corrected: string } | null; moreExamples: string[] }>;
};
/** #57 GET /prof/reports/summary — AI 주간 분석 */
export type WeeklySummary = {
  courseId: number; sectionId: number; week: number | null;
  status: 'ready' | 'no_data';
  /** no_data일 때도 안내 문구가 들어 있어요(교수 언어로 옴). */ headline: string;
  body: string | null; language: 'KO' | 'EN'; generatedAt: string | null;
  /** true면 집계가 바뀌었는데 AI를 부르지 못해 지난 요약을 보여 주는 중 */ stale: boolean;
  basedOn?: { submittedStudents: number; topErrors: Array<{ label: string; studentCount: number; rate: number | null }> };
};
export type WeeklyReport = { week: number; startDate: string; endDate: string; errors: Array<{ rank: number; tag: string; studentCount: number; rate: number; example: { original: string; corrected: string }; moreExamples: string[] }> } | null;
