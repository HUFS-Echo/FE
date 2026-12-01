/**
 * HUFS Echo — student learning mock data
 *
 * The post-login student experience is a light "study desk" with navy accents.
 * All content here is mock data; swap the exported constants for API responses later.
 */
import type { QuestionFormat } from '../api/types';

export type SubjectId = 'grammar' | 'writing' | 'speaking';

export type Subject = {
  id: SubjectId;
  name: string;
  type: string;
  course: string;
  rangeTitle: string;
  pdf: string;
  deadline: string;
  cta: string;
  tone: 'blue' | 'amber' | 'mint';
};

export const SUBJECTS: Subject[] = [
  {
    id: 'grammar',
    name: '포르투갈어 문법',
    type: '문법',
    course: 'PT-GRAM1',
    rangeTitle: '부정관사와 명사의 성·수 일치',
    pdf: 'PDF 29–30쪽',
    deadline: '11.23(일)까지',
    cta: '학습하기',
    tone: 'blue',
  },
  {
    id: 'writing',
    name: '포르투갈어 읽기와 쓰기',
    type: '작문·교정',
    course: 'PT-READ1',
    rangeTitle: '학교 파티 일기 쓰기',
    pdf: 'PDF 93쪽',
    deadline: '11.23(일)까지',
    cta: '학습하기',
    tone: 'amber',
  },
  {
    id: 'speaking',
    name: '포르투갈어 회화',
    type: '말하기',
    course: 'PT-TALK1',
    rangeTitle: '카페에서 주문하고 가격 묻기',
    pdf: 'PDF 48–49쪽',
    deadline: '11.23(일)까지',
    cta: '학습하기',
    tone: 'mint',
  },
];

export const LOCKED_SUBJECT = {
  id: 'indonesian',
  name: '인도네시아어',
  type: '기초',
  note: '준비 중',
};

export const WEEK = {
  no: 3,
  label: '3주차',
  dates: '11.17 – 11.23',
  deadline: '11.23(일)까지',
  goalDone: 3,
  goalTotal: 4,
};

export function getSubject(id: SubjectId): Subject {
  return SUBJECTS.find((subject) => subject.id === id) ?? SUBJECTS[0];
}

export const COURSE_LABELS: Record<SubjectId, string> = {
  grammar: '포르투갈어 문법',
  writing: '포르투갈어 읽기와 쓰기',
  speaking: '포르투갈어 회화',
};

export function isCourseDisabled(id: SubjectId, disabledCourses: readonly string[]): boolean {
  return disabledCourses.includes(COURSE_LABELS[id]) || disabledCourses.includes(id);
}

export type PracticeSet = {
  id: string;
  subject: SubjectId;
  kind: string;
  title: string;
  desc: string;
  count: number;
  done: number;
  minutes: number;
  status: 'done' | 'active' | 'new';
};

export const PRACTICE_SETS: Record<SubjectId, PracticeSet[]> = {
  grammar: [
    {
      id: 'r1',
      subject: 'grammar',
      kind: '문법',
      title: '빈칸 채우기',
      desc: '부정관사 um / uma를 골라 문장을 완성해요.',
      count: 10,
      done: 6,
      minutes: 8,
      status: 'active',
    },
    {
      id: 'r2',
      subject: 'grammar',
      kind: '문법',
      title: '선택형',
      desc: '관사와 명사의 성·수에 맞는 표현을 골라요.',
      count: 8,
      done: 2,
      minutes: 6,
      status: 'active',
    },
    {
      id: 'r3',
      subject: 'grammar',
      kind: '쓰기',
      title: '문장 바꿔 쓰기',
      desc: '관사를 넣어 자연스러운 문장으로 다시 써요.',
      count: 6,
      done: 0,
      minutes: 7,
      status: 'new',
    },
  ],
  writing: [
    {
      id: 'w1',
      subject: 'writing',
      kind: '작문',
      title: '초안 쓰기',
      desc: '학교 파티 일기를 80–120단어로 써요.',
      count: 1,
      done: 0,
      minutes: 15,
      status: 'active',
    },
    {
      id: 'w2',
      subject: 'writing',
      kind: '교정',
      title: '교정 반영',
      desc: 'AI 교정 카드를 읽고 문장을 다듬어요.',
      count: 3,
      done: 1,
      minutes: 6,
      status: 'active',
    },
    {
      id: 'w3',
      subject: 'writing',
      kind: '다시 쓰기',
      title: '다시 쓰기',
      desc: '교정을 반영해 한 번 더 완성해요.',
      count: 1,
      done: 0,
      minutes: 8,
      status: 'new',
    },
  ],
  speaking: [
    {
      id: 's1',
      subject: 'speaking',
      kind: '역할극',
      title: '카페 미션',
      desc: '종업원과 주문하고 가격을 물어봐요.',
      count: 2,
      done: 1,
      minutes: 10,
      status: 'active',
    },
    {
      id: 's2',
      subject: 'speaking',
      kind: '표현',
      title: '핵심 표현 연습',
      desc: '주문·가격 표현을 소리 내어 말해요.',
      count: 6,
      done: 3,
      minutes: 5,
      status: 'active',
    },
    {
      id: 's3',
      subject: 'speaking',
      kind: '자유 대화',
      title: '자유 대화',
      desc: '오늘 배운 표현으로 자유롭게 대화해요.',
      count: 1,
      done: 0,
      minutes: 8,
      status: 'new',
    },
  ],
};

export type OtherMission = {
  subject: SubjectId;
  title: string;
  meta: string;
};

export const OTHER_MISSIONS: Record<SubjectId, OtherMission[]> = {
  grammar: [
    { subject: 'writing', title: '학교 파티 일기', meta: '읽기와 쓰기 · 80–120단어' },
    { subject: 'speaking', title: '카페에서 주문하기', meta: '회화 · 역할극 10분' },
  ],
  writing: [
    { subject: 'grammar', title: '부정관사 빈칸 채우기', meta: '문법 · 10문제' },
    { subject: 'speaking', title: '카페에서 주문하기', meta: '회화 · 역할극 10분' },
  ],
  speaking: [
    { subject: 'grammar', title: '부정관사 빈칸 채우기', meta: '문법 · 10문제' },
    { subject: 'writing', title: '학교 파티 일기', meta: '읽기와 쓰기 · 80–120단어' },
  ],
};

/* ------------------------------------------------------------------ */
/* Reading                                                             */
/* ------------------------------------------------------------------ */

/**
 * 목(mock) 전용 채점 결과. "정답과 해설" 화면에서 정답 · 오답 · 부분 교정 · 답 안 함 카드를 모두 확인할 수 있도록
 * 서술형 문항은 입력한 답과 상관없이 이 결과로 채점합니다(객관식은 실제로 고른 보기로 채점해요). 실서버 모드에서는 쓰지 않아요.
 */
export type MockReviewResult = {
  status: 'correct' | 'wrong' | 'partial' | 'skipped';
  /** 내 답안(포르투갈어 문장은 포르투갈어로). 답 안 함이면 빈 문자열 */
  myAnswer: string;
  /** 피드백 한 줄 요약(한국어) */
  feedback?: string;
  /** 부분 교정일 때 고친 문장(서버 corrections의 corrected 역할) */
  corrected?: string;
};
export type ReadingQuestionType = 'form' | 'fill' | 'correct' | 'choice' | 'rewrite';

export type ReadingQuestion = {
  id: string;
  type: ReadingQuestionType;
  label: string;
  instruction: string;
  prompt: string;
  answer: string;
  options?: string[];
  explanation: string;
  source: string;
  mockResult?: MockReviewResult;
};

export const READING_QUESTIONS: ReadingQuestion[] = [
  {
    id: 'grammar-form-ser-eu', type: 'form', label: '형태 쓰기',
    instruction: '동사 ser를 주어 eu에 맞는 직설법 현재형으로 쓰세요.',
    prompt: 'eu + ser', answer: 'sou',
    explanation: '동사 ser는 eu와 함께 사용할 때 sou로 변화해요. 잘한 점: 주어에 맞는 1인칭 형태를 정확히 골랐어요.', source: 'eu + ser',
    mockResult: { status: 'correct', myAnswer: 'sou' },
  },
  {
    id: 'grammar-fill-varanda', type: 'fill', label: '빈칸 채우기',
    instruction: '제시문을 읽고 빈칸에 알맞은 부정관사를 쓰세요.',
    prompt: 'Na minha casa, tem ___ varanda.', answer: 'uma',
    explanation: 'varanda는 여성 단수 명사이므로 부정관사 uma를 써요. um은 남성 명사 앞에 써요.', source: 'Na minha casa, tem uma varanda.',
    mockResult: { status: 'wrong', myAnswer: 'um', feedback: '명사의 성을 다시 확인해 보세요.' },
  },
  {
    id: 'grammar-correct-estar', type: 'correct', label: '한 부분 고치기',
    instruction: '지금의 상태를 나타내도록, 대괄호 안의 동사만 고쳐 쓰세요.',
    prompt: 'O quarto [é] arrumado agora.', answer: 'está',
    explanation: '정돈된 현재 상태를 나타내므로 ser가 아니라 estar를 써요. agora(지금)가 있으면 일시적인 상태라는 신호예요.', source: 'O quarto está arrumado agora.',
    mockResult: { status: 'skipped', myAnswer: '' },
  },
  {
    id: 'grammar-rewrite-cozinha', type: 'rewrite', label: '문장 바꾸기',
    instruction: '주어를 A cozinha로 바꾸고, 뜻이 유지되도록 문장 전체를 다시 쓰세요.',
    prompt: 'O banheiro está sujo.', answer: 'A cozinha está suja.',
    explanation: '주어가 여성형인 A cozinha로 바뀌므로 형용사도 suja로 일치시켜요. 잘한 점: 주어와 동사 está는 정확하게 바꿨어요.', source: 'A cozinha está suja.',
    mockResult: { status: 'partial', myAnswer: 'A cozinha está sujo.', corrected: 'A cozinha está suja.', feedback: '형용사 한 단어만 고치면 정답이에요.' },
  },
  {
    id: 'grammar-choice-escritorio', type: 'choice', label: '객관식',
    instruction: '빈칸에 들어갈 부정관사를 골라 보세요.',
    prompt: 'No meu apartamento, tem ___ escritório.', answer: 'um', options: ['uma', 'um', 'uns'],
    explanation: 'escritório는 남성 단수 명사이므로 부정관사 um을 써요. uma는 여성, uns는 남성 복수 명사 앞에 써요.', source: 'No meu apartamento, tem um escritório.',
  },
];

export const PDF_EXCERPT = {
  page: '29',
  chapter: 'Gramática · Artigos indefinidos',
  title: 'um, uma, uns, umas',
  lines: [
    'Os artigos indefinidos acompanham o substantivo.',
    'um café · uma água · uns pastéis · umas maçãs',
    'Eu quero um café, por favor.',
    'Ela pede uma água sem gás.',
    'O café está na mesa.',
    'Nós queremos um sanduíche.',
  ],
  note: '남성 명사에는 um, 여성 명사에는 uma를 사용합니다.',
};

/* ------------------------------------------------------------------ */
/* Writing                                                             */
/* ------------------------------------------------------------------ */

export type WritingCorrection = {
  id: string;
  original: string;
  corrected: string;
  tag: string;
  explanation: string;
};

export const WRITING_TASK = {
  title: '학교 파티 일기',
  prompt: '지난주 학교 파티에서 있었던 일을 포르투갈어 일기로 써 보세요.',
  range: 'PDF 93쪽',
  length: '80–120단어',
  deadline: '11.23(일)까지',
  checklist: [
    { id: 'place', label: '장소를 말했나요?', keywords: ['escola', 'festa', 'salão'] },
    { id: 'food', label: '먹은 음식을 말했나요?', keywords: ['bolo', 'suco', 'comida', 'pastel'] },
    { id: 'feeling', label: '느낌을 말했나요?', keywords: ['feliz', 'divertid', 'legal', 'bom'] },
  ],
  expressions: ['foi muito divertido', 'eu comi bolo', 'eu encontrei meus amigos', 'foi um dia feliz'],
  initialDraft:
    'No sábado passado, eu fui na festa da escola. A festa foi muito legal. Eu comi bolo e bebi suco. Eu encontrei meus amigos e nós dançamos. Foi um dia feliz.',
  strengths: [
    '과거형 동사를 자연스럽게 사용했어요.',
    '문장을 짧고 명확하게 이어 갔어요.',
    '일기의 흐름이 시간 순서대로 잘 정리되어 있어요.',
  ],
  corrections: [
    {
      id: 'wc1',
      original: 'na festa',
      corrected: 'à festa',
      tag: '전치사',
      explanation: 'festa 앞에는 전치사 a가 필요하고, a + a는 à로 축약됩니다.',
    },
    {
      id: 'wc2',
      original: 'muito legal',
      corrected: 'muito divertida',
      tag: '형용사 성 일치',
      explanation: 'festa는 여성 명사라서 형용사 divertida를 씁니다.',
    },
    {
      id: 'wc3',
      original: 'encontrei meus amigos',
      corrected: 'encontrei os meus amigos',
      tag: '관사',
      explanation: '소유 대명사 앞에는 정관사 os를 함께 쓰는 것이 자연스럽습니다.',
    },
  ] satisfies WritingCorrection[],
};

/* ------------------------------------------------------------------ */
/* Speaking                                                            */
/* ------------------------------------------------------------------ */

export const SPEAKING_MISSION = {
  role: '나는 카페 손님 · 상대는 종업원',
  title: '카페에서 주문하고 가격 묻기',
  range: 'PDF 48–49쪽',
  goals: [
    { id: 'order', label: '음료 주문하기', keywords: ['quero', 'café', 'pastel', 'pedir'] },
    { id: 'price', label: '가격 묻기', keywords: ['quanto', 'custa', 'preço'] },
  ],
  expressions: [
    'Eu quero um café, por favor.',
    'Quanto custa o café?',
    'Um pastel de nata, por favor.',
    'Obrigado!',
  ],
};

/* ------------------------------------------------------------------ */
/* Correction history                                                  */
/* ------------------------------------------------------------------ */

export type HistoryItem = {
  id: string;
  date: string;
  week: string;
  original: string;
  corrected: string;
  tag: string;
  explanation: string;
  repeat: number;
  subject: SubjectId;
  /** 틀렸던 문제 정보(B8 questionType·instruction·prompt의 mock 값). questionType은 문항 형식 코드 */
  questionType?: QuestionFormat;
  instruction?: string;
  prompt?: string;
  /** mock 전용: 이미 AI 오류로 신고한 교정 */
  reported?: boolean;
  /** mock 전용: 이 교정으로 만드는 주차 맞춤 연습 문제(보기 선택형) */
  practice?: { instruction: string; sentence: string; choices: string[]; answer: string; explanation: string };
};
/** 주차별 틀린 문제(mock). 배열 순서 + 1이 correctionId예요. */
export const CORRECTION_HISTORY: HistoryItem[] = [
  {
    id: 'h1', date: '오늘', week: '3주차', subject: 'grammar',
    questionType: 'FILL_BLANK', instruction: '빈칸에 알맞은 부정관사를 쓰세요.', prompt: 'Eu quero ____ café.',
    original: 'Eu quero café.', corrected: 'Eu quero um café.', tag: '관사',
    explanation: 'café는 셀 수 있는 남성 명사라서 앞에 부정관사 um이 필요해요.', repeat: 3,
    practice: { instruction: '빈칸에 알맞은 형용사 형태를 고르세요.', sentence: 'A casa da Ana é muito ____.', choices: ['bonito', 'bonita', 'bonitos', 'bonitas'], answer: 'bonita', explanation: 'casa는 여성 명사라서 형용사도 여성형 bonita를 써요.' },
  },
  {
    id: 'h2', date: '오늘', week: '3주차', subject: 'writing', reported: true,
    questionType: 'REPLY', instruction: '파티가 어땠는지 한 문장으로 쓰세요.', prompt: 'Como foi a festa?',
    original: 'A festa foi muito legal.', corrected: 'A festa foi muito divertida.', tag: '형용사 성 일치',
    explanation: 'festa는 여성 명사라서 형용사도 여성형 divertida로 맞춰요.', repeat: 1,
    practice: { instruction: '빈칸에 알맞은 관사를 고르세요.', sentence: 'Eu quero ____ água, por favor.', choices: ['um', 'uma', 'uns', 'umas'], answer: 'uma', explanation: 'água는 여성 단수 명사라서 부정관사 uma를 써요.' },
  },
  {
    id: 'h3', date: '어제', week: '3주차', subject: 'speaking',
    questionType: 'SPEAK', instruction: '어제 어디에 갔는지 말해 보세요.', prompt: 'Aonde você foi ontem?',
    original: 'Eu fui na festa.', corrected: 'Eu fui à festa.', tag: '전치사 축약',
    explanation: 'ir(가다) 뒤에는 전치사 a를 써요. a + a(festa의 관사)는 à로 축약돼요.', repeat: 2,
    practice: { instruction: '빈칸에 알맞은 표현을 고르세요.', sentence: 'Amanhã eu vou ____ praia.', choices: ['na', 'à', 'ao', 'a a'], answer: 'à', explanation: 'ir 뒤의 a와 여성 관사 a가 만나 à로 축약돼요.' },
  },
  {
    id: 'h4', date: '11.12', week: '2주차', subject: 'grammar',
    questionType: 'FIX_PART', instruction: '대괄호 안의 전치사를 알맞게 고쳐 쓰세요.', prompt: 'O café está [no] mesa.',
    original: 'O café está no mesa.', corrected: 'O café está na mesa.', tag: '전치사',
    explanation: 'mesa는 여성 명사라서 em + a = na를 써요.', repeat: 1,
    practice: { instruction: '빈칸에 알맞은 표현을 고르세요.', sentence: 'O livro está ____ cadeira.', choices: ['no', 'na', 'nos', 'em o'], answer: 'na', explanation: 'cadeira는 여성 명사라서 em + a = na를 써요.' },
  },
  {
    id: 'h5', date: '11.12', week: '2주차', subject: 'speaking',
    questionType: 'REPLY_LINE', instruction: '역이 어디에 있는지 한 문장으로 답하세요.', prompt: 'Onde fica a estação?',
    original: 'A estação fica em frente o banco.', corrected: 'A estação fica em frente ao banco.', tag: '전치사',
    explanation: 'em frente 뒤에는 a가 와요. a + o는 ao로 축약돼요.', repeat: 0,
    practice: { instruction: '빈칸에 알맞은 표현을 고르세요.', sentence: 'O hotel fica ao lado ____ museu.', choices: ['de', 'do', 'da', 'no'], answer: 'do', explanation: 'ao lado de + o museu → do museu로 축약돼요.' },
  },
  {
    id: 'h6', date: '11.11', week: '2주차', subject: 'writing',
    questionType: 'WRITE_REQUIRED', instruction: '친구가 마시고 싶은 것을 한 문장으로 쓰세요.', prompt: 'O que ela quer beber?',
    original: 'Ela quer um água.', corrected: 'Ela quer uma água.', tag: '관사',
    explanation: 'água는 여성 명사라서 uma를 써요.', repeat: 2,
    practice: { instruction: '빈칸에 알맞은 관사를 고르세요.', sentence: 'Nós queremos ____ sumo de laranja.', choices: ['um', 'uma', 'uns', 'umas'], answer: 'um', explanation: 'sumo는 남성 단수 명사라서 um을 써요.' },
  },
  {
    id: 'h7', date: '11.05', week: '1주차', subject: 'grammar',
    questionType: 'FORM_WRITE', instruction: '주어 nós에 맞게 동사 ser를 써서 문장을 완성하세요.', prompt: 'Nós ____ estudantes.',
    original: 'Nós é estudantes.', corrected: 'Nós somos estudantes.', tag: '동사 활용',
    explanation: 'ser는 주어 nós와 함께 쓰면 somos로 변해요.', repeat: 0,
    practice: { instruction: '빈칸에 알맞은 ser의 형태를 고르세요.', sentence: 'Eles ____ do Brasil.', choices: ['é', 'são', 'somos', 'sou'], answer: 'são', explanation: 'eles(그들)와 함께 쓰는 ser의 현재형은 são예요.' },
  },
  {
    id: 'h8', date: '11.04', week: '1주차', subject: 'writing',
    questionType: 'WRITE_REQUIRED', instruction: '어느 나라에서 왔는지 한 문장으로 소개하세요.', prompt: 'De onde você é?',
    original: 'Eu sou de Coreia.', corrected: 'Eu sou da Coreia.', tag: '전치사 축약',
    explanation: 'Coreia는 여성 명사라서 de + a = da로 써요.', repeat: 1,
    practice: { instruction: '빈칸에 알맞은 표현을 고르세요.', sentence: 'O João é ____ Portugal.', choices: ['de', 'do', 'da', 'dos'], answer: 'de', explanation: 'Portugal은 관사 없이 쓰는 나라 이름이라 de만 써요.' },
  },
  // 자유 연습에서 나온 교정(주차 없음). 주차 탭에는 섞이지 않고 "자유 연습" 탭에만 보여요.
  {
    id: 'h9', date: '어제', week: '자유 연습', subject: 'writing',
    questionType: 'REPLY', instruction: '쓰고 싶은 문장을 자유롭게 써 보세요.', prompt: 'O que você fez no fim de semana?',
    original: 'Eu vai ao parque com minha amiga.', corrected: 'Eu fui ao parque com minha amiga.', tag: '과거형',
    explanation: '지난 주말에 한 일이라 ir의 과거형 fui를 써요.', repeat: 0,
    practice: { instruction: '빈칸에 알맞은 ir의 과거형을 고르세요.', sentence: 'Ontem eu ____ ao cinema.', choices: ['vou', 'fui', 'foi', 'vai'], answer: 'fui', explanation: 'ontem(어제)은 지난 일이라 ir의 과거형 fui를 써요.' },
  },
  {
    id: 'h10', date: '11.18', week: '자유 연습', subject: 'speaking',
    questionType: 'SPEAK', instruction: '질문에 자유롭게 답해 보세요.', prompt: 'Qual é a sua comida favorita?',
    original: 'A minha comida favorito é bibimbap.', corrected: 'A minha comida favorita é bibimbap.', tag: '형용사 성 일치',
    explanation: 'comida는 여성 명사라서 형용사도 여성형 favorita를 써요.', repeat: 1,
    practice: { instruction: '빈칸에 알맞은 형용사 형태를 고르세요.', sentence: 'A minha cor ____ é azul.', choices: ['favorito', 'favorita', 'favoritos', 'favoritas'], answer: 'favorita', explanation: 'cor는 여성 명사라서 형용사도 여성형 favorita를 써요.' },
  },
];

/* ------------------------------------------------------------------ */
/* Weeks                                                               */
/* ------------------------------------------------------------------ */

export type WeekStatus = 'done' | 'active' | 'locked';

export type WeekItem = {
  no: number;
  dates: string;
  range: string;
  pdf: string;
  status: WeekStatus;
  participation?: number;
  accuracy?: number;
  openAt?: string;
};

export const WEEKS: WeekItem[] = [
  {
    no: 1,
    dates: '11.03 – 11.09',
    range: '인사와 자기소개',
    pdf: 'PDF 8–12쪽',
    status: 'done',
    participation: 92,
    accuracy: 88,
  },
  {
    no: 2,
    dates: '11.10 – 11.16',
    range: '길 묻고 답하기',
    pdf: 'PDF 18–22쪽',
    status: 'done',
    participation: 88,
    accuracy: 82,
  },
  {
    no: 3,
    dates: '11.17 – 11.23',
    range: '부정관사와 명사의 성·수 일치',
    pdf: 'PDF 29–30쪽',
    status: 'active',
    participation: 76,
    accuracy: 84,
  },
  {
    no: 4,
    dates: '11.24 – 11.30',
    range: '시장에서 가격 묻기',
    pdf: 'PDF 38–42쪽',
    status: 'locked',
    openAt: '11.24에 열려요',
  },
  {
    no: 5,
    dates: '12.01 – 12.07',
    range: '리스본 여행',
    pdf: 'PDF 52–58쪽',
    status: 'locked',
    openAt: '12.01에 열려요',
  },
  {
    no: 6,
    dates: '12.08 – 12.14',
    range: '학교 생활과 친구',
    pdf: 'PDF 64–70쪽',
    status: 'locked',
    openAt: '12.08에 열려요',
  },
  { no: 7, dates: '12.15 – 12.21', range: '하루 일과와 시간 말하기', pdf: 'PDF 72–77쪽', status: 'locked', openAt: '12.15에 열려요' },
  { no: 8, dates: '12.22 – 12.28', range: '음식과 식당 메뉴', pdf: 'PDF 79–84쪽', status: 'locked', openAt: '12.22에 열려요' },
  { no: 9, dates: '12.29 – 01.04', range: '가족과 성격 묘사', pdf: 'PDF 86–91쪽', status: 'locked', openAt: '12.29에 열려요' },
  { no: 10, dates: '01.05 – 01.11', range: '주말 계획과 초대하기', pdf: 'PDF 94–99쪽', status: 'locked', openAt: '01.05에 열려요' },
  { no: 11, dates: '01.12 – 01.18', range: '날씨와 계절 이야기', pdf: 'PDF 101–106쪽', status: 'locked', openAt: '01.12에 열려요' },
  { no: 12, dates: '01.19 – 01.25', range: '교통수단과 이동 경로', pdf: 'PDF 108–113쪽', status: 'locked', openAt: '01.19에 열려요' },
  { no: 13, dates: '01.26 – 02.01', range: '건강 상태와 약국에서 말하기', pdf: 'PDF 115–120쪽', status: 'locked', openAt: '01.26에 열려요' },
  { no: 14, dates: '02.02 – 02.08', range: '쇼핑과 옷 고르기', pdf: 'PDF 122–127쪽', status: 'locked', openAt: '02.02에 열려요' },
  { no: 15, dates: '02.09 – 02.15', range: '좋아하는 장소 소개하기', pdf: 'PDF 129–134쪽', status: 'locked', openAt: '02.09에 열려요' },
];
