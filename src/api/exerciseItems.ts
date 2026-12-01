import { FORMAT_LABELS, TEMPLATE_FORMATS } from './practiceSets';
import type { Question } from './types';

/**
 * AI 출제 초안의 문항 하나(GET /prof/scopes/{scopeId}/ai/exercises 의 items[]).
 * 문항 수정(PUT .../items/{itemId})은 이 모양을 통째로 보냅니다. 모르는 칸도 그대로 돌려보내야 해서 나머지 키는 열어 둡니다.
 */
export type DraftItem = {
  id?: string;
  template_id?: string;
  variant?: string;
  student_view?: Record<string, unknown>;
  grading?: Record<string, unknown>;
  audio_preparation?: Record<string, unknown>;
  [key: string]: unknown;
};
type DraftOption = { id?: string; text?: string };
type DraftCriterion = { id?: string; description_ko?: string; missing_code?: string; [key: string]: unknown };

/** 문항 화면의 "문장" 칸이 어느 키에서 왔는지(수정하면 같은 키로 돌려보냅니다). 순서가 우선순위예요. */
const PROMPT_KEYS = ['target_text_pt', 'utterance_pt', 'passage_pt', 'context_ko'] as const;
type PromptKey = typeof PROMPT_KEYS[number];
/** "정답" 칸이 어느 값에서 왔는지 */
type AnswerKey = 'accepted' | 'option' | 'sample_pt' | 'sample_ko' | null;

/** 서버 문항을 다시 보낼 때 필요한 정보. 화면 문항(Question/Exercise)에 붙여 둡니다. */
export type DraftMeta = {
  itemId: string;
  templateId: string;
  variant?: string;
  /** grading.method (short_text · single_choice · short_response · writing · speech · read_aloud) */
  method?: string;
  promptKey: PromptKey | null;
  answerKey: AnswerKey;
  /** 서버가 준 원본. 바꾸지 않는 칸(source_refs, goal_ko, error_by_answer 등)은 이 값 그대로 보냅니다. */
  raw: DraftItem;
};

/** 화면이 이 문항에서 고칠 수 있는 값(Exercise의 일부). */
export type DraftEditable = {
  prompt: string; answer: string; explanation: string;
  options?: string[]; instruction?: string; passage?: string; question?: string;
  acceptedAnswers?: Array<{ text: string; partial?: boolean }>;
  mustInclude?: string[]; exampleAnswer?: string; audioText?: string;
};

const text = (value: unknown): string => typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';
const list = <T>(value: unknown): T[] => Array.isArray(value) ? value as T[] : [];
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** 단답형(정답 목록으로 채점)인지. 허용 답안은 이 문항에만 저장됩니다. */
export const acceptsAnswerList = (meta?: DraftMeta) => meta?.method === 'short_text' || (!meta?.method && Array.isArray(meta?.raw.grading?.accepted_answers));
/** 채점 기준(criteria)이 있는 서술·말하기형인지 */
export const hasCriteria = (meta?: DraftMeta) => Array.isArray(meta?.raw.grading?.criteria);

/** items[] 하나 → 화면용 Question */
export function questionFromDraftItem(item: DraftItem, index: number): Question {
  const view = item.student_view ?? {};
  const grading = item.grading ?? {};
  const options = list<DraftOption>(view.options);
  const accepted = list<unknown>(grading.accepted_answers).map(text).filter(Boolean);
  const correctOption = options.find((option) => option.id === grading.correct_option_id);
  const format = TEMPLATE_FORMATS[item.template_id ?? ''] ?? (options.length ? 'MULTIPLE_CHOICE' : 'FILL_BLANK');
  const audioText = text(item.audio_preparation?.script_pt);
  const promptKey = PROMPT_KEYS.find((key) => text(view[key])) ?? null;
  // 이해형 단답(short_response: 세부 정보·목적·듣기 의도)은 학생이 한국어로 답해서 한국어 예시가 정답이에요.
  const samples: AnswerKey[] = grading.method === 'short_response' ? ['sample_ko', 'sample_pt'] : ['sample_pt', 'sample_ko'];
  const sampleKey = samples.find((key) => text(grading[key === 'sample_ko' ? 'sample_answer_ko' : 'sample_answer_pt'])) ?? null;
  const answerKey: AnswerKey = accepted.length ? 'accepted' : correctOption ? 'option' : sampleKey;
  const answer = answerKey === 'accepted' ? accepted[0] : answerKey === 'option' ? text(correctOption?.text) : answerKey === 'sample_pt' ? text(grading.sample_answer_pt) : answerKey === 'sample_ko' ? text(grading.sample_answer_ko) : '';
  const criteria = list<DraftCriterion>(grading.criteria);
  const itemId = text(item.id) || `question-${index + 1}`;
  const prompt = audioText || (promptKey ? text(view[promptKey]) : '');
  const meta: DraftMeta = { itemId, templateId: text(item.template_id), variant: item.variant, method: text(grading.method) || undefined, promptKey, answerKey, raw: clone(item) };
  return {
    questionId: index + 1,
    itemId,
    format,
    typeLabel: FORMAT_LABELS[format],
    sentence: prompt || text(view.instruction_ko) || text(view.character_line_ko),
    prompt: prompt || text(view.instruction_ko),
    instruction: text(view.instruction_ko) || undefined,
    answer,
    choices: options.length ? options.map((option) => text(option.text)) : null,
    ...(options.length ? { choiceIds: options.map((option) => text(option.id)) } : {}),
    explanation: text(grading.feedback_ko),
    ...(text(view.passage_pt) ? { passage: text(view.passage_pt) } : {}),
    // 질문·상황 칸은 context_ko입니다(문장 칸이 이미 context_ko를 쓰면 비워 둬요).
    question: promptKey === 'context_ko' ? '' : text(view.context_ko),
    ...(answerKey === 'accepted' ? { acceptedAnswers: accepted.slice(1).map((value) => ({ text: value })) } : {}),
    ...(criteria.length ? { mustInclude: criteria.map((criterion) => text(criterion.description_ko)).filter(Boolean) } : {}),
    ...(text(grading.sample_answer_pt) ? { exampleAnswer: text(grading.sample_answer_pt) } : {}),
    ...(audioText ? { audioText } : {}),
    draft: meta,
  };
}

/** GET·PUT·regenerate 응답(세트 전체) → 화면용 Question[] */
export function questionsFromDraft(payload: unknown): Question[] {
  return list<DraftItem>((payload as { items?: unknown } | null)?.items).map(questionFromDraftItem);
}

const uniqueStrings = (values: string[]) => [...new Set(values.map((value) => value.trim()).filter(Boolean))];

/**
 * 화면에서 고친 값을 서버 문항에 다시 씌웁니다. 바꿀 칸만 바꾸고, 유형(template_id·variant)과 근거(source_refs)는 그대로 둬요.
 * 명세: instruction→instruction_ko, passage→passage_pt, 문장→target_text_pt/context_ko 등(원래 있던 키),
 * choices→options[]+correct_option_id, acceptedAnswers→accepted_answers(단답형), exampleAnswer→sample_answer_pt,
 * mustInclude→criteria, explanation→feedback_ko, audioText→audio_preparation.script_pt.
 */
export function draftItemFromEdit(meta: DraftMeta, edit: DraftEditable): DraftItem {
  const item = clone(meta.raw);
  item.id = meta.itemId;
  const view: Record<string, unknown> = { ...(item.student_view ?? {}) };
  const grading: Record<string, unknown> = { ...(item.grading ?? {}) };
  const setText = (target: Record<string, unknown>, key: string, value: string | undefined) => {
    if (value === undefined) return;
    if (value.trim()) target[key] = value; else if (key in target) delete target[key];
  };

  setText(view, 'instruction_ko', edit.instruction);
  if (edit.passage !== undefined && ('passage_pt' in view || edit.passage.trim())) setText(view, 'passage_pt', edit.passage);
  if (edit.question !== undefined && meta.promptKey !== 'context_ko' && ('context_ko' in view || edit.question.trim())) setText(view, 'context_ko', edit.question);

  const audio = item.audio_preparation;
  if (audio && edit.audioText !== undefined) item.audio_preparation = { ...audio, script_pt: edit.audioText.trim() || text(audio.script_pt) };
  else if (meta.promptKey) {
    // 음성 문항은 문장 칸이 곧 음성 대본이라, 대본이 없는 문항만 문장 키에 씁니다.
    const original = text(meta.raw.student_view?.[meta.promptKey]);
    // 문장 칸을 고쳤을 때만 씁니다(지문 칸만 고쳤으면 위에서 쓴 지문이 그대로 남아요).
    if (edit.prompt !== original) setText(view, meta.promptKey, edit.prompt);
  } else if (!audio && edit.prompt.trim() && edit.prompt !== text(meta.raw.student_view?.instruction_ko)) {
    // 문장 칸이 없던 문항(안내만 있는 문항)에 문장을 새로 넣은 경우
    view.target_text_pt = edit.prompt;
  }

  const options = list<DraftOption>(view.options);
  if (options.length && edit.options) {
    const used = new Set<string>();
    let next = 1;
    const freshId = () => { while (used.has(`opt_${next}`) || options.some((option) => option.id === `opt_${next}`)) next += 1; return `opt_${next}`; };
    const texts = edit.options.map((value) => value.trim()).filter(Boolean);
    const nextOptions = texts.map((value, index) => {
      const keep = options[index]?.id && !used.has(options[index].id!) ? options[index].id! : freshId();
      used.add(keep);
      return { ...(options[index] ?? {}), id: keep, text: value };
    });
    view.options = nextOptions;
    const correct = nextOptions.find((option) => option.text === edit.answer.trim());
    if (correct) grading.correct_option_id = correct.id;
    // 없어진 선택지·정답이 된 선택지는 오답 설명에서 뺍니다.
    if (Array.isArray(grading.error_by_option)) grading.error_by_option = (grading.error_by_option as Array<{ option_id?: string }>).filter((entry) => used.has(entry.option_id ?? '') && entry.option_id !== grading.correct_option_id);
  }

  if (meta.answerKey === 'accepted' || (acceptsAnswerList(meta) && edit.answer.trim())) {
    const answers = uniqueStrings([edit.answer, ...(edit.acceptedAnswers ?? []).map((entry) => entry.text)]);
    grading.accepted_answers = answers;
    // 정답으로 인정한 답은 오답 예시에서 뺍니다(서로 어긋나면 출제 규칙 위반).
    if (Array.isArray(grading.error_by_answer)) grading.error_by_answer = (grading.error_by_answer as Array<{ answer?: string }>).filter((entry) => !answers.includes(text(entry.answer).trim()));
  } else if (meta.answerKey === 'sample_ko') setText(grading, 'sample_answer_ko', edit.answer);
  // 예시 답안(sample_answer_pt)은 "정답" 칸과 "예시 답안" 칸 둘 다에서 고칠 수 있어요. 바뀐 쪽 값을 씁니다.
  const originalSample = text(meta.raw.grading?.sample_answer_pt);
  const sampleEdits = [...(meta.answerKey === 'sample_pt' ? [edit.answer] : []), ...(edit.exampleAnswer !== undefined ? [edit.exampleAnswer] : [])];
  const changedSample = sampleEdits.find((value) => value !== originalSample);
  if (changedSample !== undefined && ('sample_answer_pt' in grading || changedSample.trim())) setText(grading, 'sample_answer_pt', changedSample);

  if (hasCriteria(meta) && edit.mustInclude) {
    const current = list<DraftCriterion>(grading.criteria);
    const fallbackCode = current[current.length - 1]?.missing_code ?? 'required_detail_missing';
    const ids = new Set(current.map((criterion) => criterion.id));
    let next = 1;
    const freshId = () => { while (ids.has(`crit_${next}`)) next += 1; ids.add(`crit_${next}`); return `crit_${next}`; };
    grading.criteria = uniqueStrings(edit.mustInclude).map((description, index) => current[index]
      ? { ...current[index], description_ko: description }
      : { id: freshId(), description_ko: description, missing_code: fallbackCode });
  }

  if (edit.explanation !== undefined) setText(grading, 'feedback_ko', edit.explanation);
  item.student_view = view;
  item.grading = grading;
  return item;
}
