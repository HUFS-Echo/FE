import type { MockReviewResult } from './learning';
export type SpeakingPracticeQuestion = {
  id: string;
  label: string;
  instruction: string;
  promptType: 'audio' | 'boo' | 'sentence';
  prompt: string;
  responseType: 'text' | 'recording' | 'choice';
  placeholder?: string;
  options?: string[];
  answer: string;
  explanation: string;
  mockResult?: MockReviewResult;
};

export const SPEAKING_PRACTICE_QUESTIONS: SpeakingPracticeQuestion[] = [
  {
    id: 'listen-balcony',
    label: '듣고 이해하기',
    instruction: '에코가 무엇을 물었는지 한국어로 짧게 적으세요.',
    promptType: 'audio',
    prompt: 'A sua casa tem uma varanda?',
    responseType: 'text',
    placeholder: '한국어로 짧게 적어 보세요',
    answer: '집에 발코니가 있는지 물었어요.',
    explanation: '에코는 A sua casa tem uma varanda?(당신 집에 발코니가 있나요?)라고 물었어요. 잘한 점: 질문의 핵심 단어 varanda를 알아들었어요.',
    mockResult: { status: 'correct', myAnswer: '집에 발코니가 있는지 물었어요.' },
  },
  {
    id: 'write-living-room',
    label: '응답 한 줄 쓰기',
    instruction: '에코의 질문에 포르투갈어 한 문장으로 답하세요.',
    promptType: 'boo',
    prompt: 'O que você faz na sala de estar?',
    responseType: 'text',
    placeholder: '여기에 답을 적어 보세요',
    answer: 'Eu assisto à televisão na sala de estar.',
    explanation: '질문이 거실(sala de estar)에서 하는 일을 묻고 있어요. 답에도 na sala de estar를 넣어 장소를 분명히 해요.',
    mockResult: { status: 'skipped', myAnswer: '' },
  },
  {
    id: 'speak-garden',
    label: '직접 말하기',
    instruction: '에코의 음성 질문을 듣고 포르투갈어 한 문장으로 답하세요.',
    promptType: 'audio',
    prompt: 'Como é o seu jardim?',
    responseType: 'recording',
    answer: 'O meu jardim é grande.',
    explanation: 'Como é o seu jardim?(정원은 어때요?)에는 정원의 특징을 말해요. jardim은 남성 명사라 형용사도 남성형으로 맞춰요.',
    mockResult: { status: 'partial', myAnswer: 'O meu jardim é grandes.', corrected: 'O meu jardim é grande.', feedback: '형용사의 수만 고치면 정답이에요.' },
  },
  {
    id: 'read-balcony',
    label: '소리 내어 읽기',
    instruction: '화면의 포르투갈어 문장을 자연스럽게 읽고 녹음하세요.',
    promptType: 'sentence',
    prompt: 'A minha varanda é estreita.',
    responseType: 'recording',
    answer: 'A minha varanda é estreita.',
    explanation: '받아쓰기에서 estreita가 다른 단어로 들렸어요. 끝소리 -ta를 또렷하게 읽어 보세요.',
    mockResult: { status: 'wrong', myAnswer: 'A minha varanda é estrela.', feedback: '발음이 다르게 들린 단어를 확인해 보세요.' },
  },
  {
    id: 'choose-bedroom',
    label: '객관식',
    instruction: '에코의 질문에 알맞은 응답을 고르세요.',
    promptType: 'boo',
    prompt: 'Onde você joga no computador?',
    responseType: 'choice',
    options: ['É grande.', 'Está limpo.', 'No quarto.'],
    answer: 'No quarto.',
    explanation: 'Onde는 "어디에서"를 묻는 표현이라 장소로 답해요. No quarto는 "방에서"라는 뜻이에요.',
  },
];
