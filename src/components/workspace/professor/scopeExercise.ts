import type { Question, QuestionFormat } from '../../../api/types';
import { FORMAT_LABELS } from '../../../api/practiceSets';
import { draftItemFromEdit, type DraftItem, type DraftMeta } from '../../../api/exerciseItems';

export type ScopeSubject = '포르투갈어 문법' | '포르투갈어 읽기와 쓰기' | '포르투갈어 회화';

/** 학습 범위 문항(교수 화면). 기본 칸은 A21/A24가 받는 값이고, 나머지는 문항 수정 팝업의 유형별 칸이에요. */
export type Exercise = {
  id: string; prompt: string; answer: string; explanation: string; page: number; options?: string[];
  /** 프론트 제안: 문항 수정 API에 포함 요청 */ type?: QuestionFormat;
  /** 프론트 제안: 문항 수정 API에 포함 요청 */ typeLabel?: string;
  /** 프론트 제안: 문항 수정 API에 포함 요청 */ instruction?: string;
  /** 프론트 제안: 문항 수정 API에 포함 요청 */ passage?: string;
  /** 프론트 제안: 문항 수정 API에 포함 요청 */ question?: string;
  /** 프론트 제안: 문항 수정 API에 포함 요청 */ acceptedAnswers?: { text: string; partial?: boolean }[];
  /** 프론트 제안: 문항 수정 API에 포함 요청 */ accentPartial?: boolean;
  /** 프론트 제안: 문항 수정 API에 포함 요청 */ mustInclude?: string[];
  /** 프론트 제안: 문항 수정 API에 포함 요청 */ rubric?: string;
  /** 프론트 제안: 문항 수정 API에 포함 요청 */ exampleAnswer?: string;
  /** 프론트 제안: 문항 수정 API에 포함 요청 */ pronunciationWords?: string[];
  /** 프론트 제안: 문항 수정 API에 포함 요청 */ recordLimitSec?: number;
  /** 프론트 제안: 문항 수정 API에 포함 요청 */ audioText?: string;
  /** 서버 AI 출제 문항이면 원본·문항 id. 수정은 PUT .../ai/exercises/items/{itemId}로 저장해요(목 문항에는 없음). */
  draft?: DraftMeta;
};

/** 문항 수정 팝업의 칸 구성(피그마 11종 + 모르는 유형의 기본형) */
export type EditKind = 'grammarText' | 'grammarChoice' | 'readChoose' | 'findInfo' | 'writeRequired' | 'readAloud' | 'speakReply' | 'listenChoose' | 'basic';

/** A24 응답의 문항 유형(format)과 과목으로 팝업 칸을 정합니다. 모르면 기본형이에요. */
export function editKindOf(subject: ScopeSubject, exercise: Exercise): EditKind {
  const type = exercise.type;
  const hasChoices = Boolean(exercise.options?.length);
  if (subject === '포르투갈어 문법') {
    if (type === 'MULTIPLE_CHOICE' || hasChoices) return 'grammarChoice';
    return type === 'FORM_WRITE' || type === 'FILL_BLANK' || type === 'FIX_PART' || type === 'REWRITE' || !type ? 'grammarText' : 'basic';
  }
  if (subject === '포르투갈어 읽기와 쓰기') {
    if (type === 'MULTIPLE_CHOICE' || hasChoices) return 'readChoose';
    if (type === 'FIND_INFO' || type === 'FIND_PURPOSE') return 'findInfo';
    if (type === 'WRITE_REQUIRED' || type === 'REPLY') return 'writeRequired';
    return 'basic';
  }
  if (type === 'READ_ALOUD') return 'readAloud';
  if (type === 'SPEAK' || type === 'REPLY_LINE') return 'speakReply';
  if (type === 'LISTEN' || hasChoices) return 'listenChoose';
  return 'basic';
}

export const stripAccents = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** 악센트만 빠진 답(정답과 글자는 같고 악센트만 다른 답)인지 */
export const isAccentOnlyDifference = (value: string, answer: string) => value.trim() !== answer.trim() && stripAccents(value.trim()).toLocaleLowerCase() === stripAccents(answer.trim()).toLocaleLowerCase();

const EDIT_FIELD_KEYS = ['passage', 'question', 'acceptedAnswers', 'accentPartial', 'mustInclude', 'rubric', 'exampleAnswer', 'pronunciationWords', 'recordLimitSec', 'audioText'] as const;

/** 서버·목 문항 → 교수 화면 문항 */
export function exerciseFromQuestion(question: Question, index: number): Exercise {
  // 서버가 저장할 때 format을 MULTIPLE_CHOICE로 받기 때문에, 목 저장에서는 editFormat으로 원래 유형을 지킵니다.
  const type = question.editFormat ?? (question.format !== 'MULTIPLE_CHOICE' || question.choices?.length ? question.format : undefined);
  const extra: Partial<Exercise> = {};
  for (const key of EDIT_FIELD_KEYS) if (question[key] !== undefined) (extra as Record<string, unknown>)[key] = question[key];
  return {
    id: String(question.questionId || index + 1), prompt: question.prompt ?? question.sentence, answer: question.answer, explanation: question.explanation ?? '', page: question.sourcePage ?? 1,
    ...(question.choices?.length ? { options: question.choices } : {}),
    ...(type ? { type } : {}), ...(question.typeLabel ? { typeLabel: question.typeLabel } : {}), ...(question.instruction ? { instruction: question.instruction } : {}),
    ...extra,
    ...(question.draft ? { draft: question.draft } : {}),
  };
}

/** 고친 문항 → 문항 수정 API(PUT .../items/{itemId})에 보낼 문항 전체. 서버 문항이 아니면 null */
export function exerciseToDraftItem(exercise: Exercise): DraftItem | null {
  if (!exercise.draft) return null;
  return draftItemFromEdit(exercise.draft, { prompt: exercise.prompt, answer: exercise.answer, explanation: exercise.explanation, options: exercise.options, instruction: exercise.instruction ?? '', passage: exercise.passage, question: exercise.question, acceptedAnswers: exercise.acceptedAnswers, mustInclude: exercise.mustInclude, exampleAnswer: exercise.exampleAnswer, audioText: exercise.audioText });
}

/**
 * 교수 화면 문항 → A19/A21에 보낼 문항.
 * 지금 보내는 값(문장·정답·선택지·설명·근거 쪽)과 format은 그대로 두고, 새 칸은 Question의 선택 필드로만 붙여요.
 * 실서버 요청을 만드는 toApiQuestions는 정해진 칸만 골라 보내서 새 칸은 서버로 가지 않습니다(저장 실패 없음). 목은 그대로 저장해 유형을 지켜요.
 */
export function questionsForApi(exercises: Exercise[]): Question[] {
  return exercises.map((item, index) => {
    const extra: Partial<Question> = {};
    for (const key of EDIT_FIELD_KEYS) if (item[key] !== undefined) (extra as Record<string, unknown>)[key] = item[key];
    return {
      questionId: Number(item.id.replace(/\D/g, '')) || index + 1, format: 'MULTIPLE_CHOICE', sentence: item.prompt, answer: item.answer, choices: item.options ?? null, explanation: item.explanation, sourcePage: item.page,
      ...(item.type ? { editFormat: item.type } : {}), ...(item.typeLabel ? { typeLabel: item.typeLabel } : {}), ...(item.instruction ? { instruction: item.instruction } : {}),
      ...extra,
    };
  });
}

/** 미리보기·팝업에 보여 줄 유형 이름 */
export function typeLabelOf(exercise: Exercise) {
  return exercise.typeLabel ?? (exercise.type ? FORMAT_LABELS[exercise.type] : undefined) ?? '문항';
}

/**
 * 학생 연습 화면 컴포넌트에 넘길 문항으로 바꿉니다(학생 화면과 같은 모습으로 미리보기).
 * 과목별 매퍼(mapGrammarQuestion 등)가 이 값을 학생 화면 문항으로 마저 바꿔요.
 */
export function previewQuestion(exercise: Exercise, index: number, kind: EditKind): Question {
  const base: Question = {
    questionId: index + 1, itemId: exercise.id, format: exercise.type ?? (exercise.options?.length ? 'MULTIPLE_CHOICE' : 'FILL_BLANK'),
    sentence: exercise.prompt, prompt: exercise.prompt, answer: exercise.answer, choices: exercise.options?.length ? exercise.options : null,
    instruction: exercise.instruction ?? '알맞은 답을 입력하세요.', typeLabel: typeLabelOf(exercise), answerType: exercise.options?.length ? 'CHOICE' : 'TEXT',
  };
  if (kind === 'readChoose') { const text = [exercise.passage ?? exercise.prompt, exercise.question].filter(Boolean).join('\n\n'); return { ...base, sentence: text, prompt: text, promptType: 'reading' }; }
  if (kind === 'findInfo') { const text = exercise.prompt || exercise.question || ''; return { ...base, sentence: text, prompt: text, promptType: 'reading', instruction: [exercise.instruction, exercise.question].filter(Boolean).join(' ') }; }
  if (kind === 'writeRequired') return { ...base, promptType: 'boo' };
  if (kind === 'readAloud') return { ...base, promptType: 'sentence', answerType: 'AUDIO', choices: null };
  if (kind === 'speakReply') { const text = exercise.audioText ?? exercise.prompt; return { ...base, sentence: text, prompt: text, promptType: 'audio', answerType: 'AUDIO', choices: null }; }
  if (kind === 'listenChoose') { const text = exercise.audioText ?? exercise.prompt; return { ...base, sentence: text, prompt: text, promptType: 'audio', instruction: [exercise.instruction, exercise.question].filter(Boolean).join(' '), answerType: 'CHOICE' }; }
  return base;
}
