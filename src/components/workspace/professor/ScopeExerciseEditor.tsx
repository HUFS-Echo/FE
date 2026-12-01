import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { MockDataNotice } from '../../common/MockDataNotice';
import { acceptsAnswerList, hasCriteria } from '../../../api/exerciseItems';
import { editKindOf, isAccentOnlyDifference, typeLabelOf, type EditKind, type Exercise, type ScopeSubject } from './scopeExercise';

type Props = {
  exercise: Exercise;
  number: number;
  subject: ScopeSubject;
  week: number;
  /** 목 데이터로 보는 중이면 안내 줄을 보여 줍니다. */
  mock: boolean;
  /** 저장. 서버 문항이면 API 결과를 기다리고, 실패하면 Error를 던져 팝업에 이유를 보여 줍니다. */
  onSave: (next: Exercise) => void | Promise<void>;
  onClose: () => void;
  /**
   * "이 문항만 AI로 다시 만들기" — 바꿀 문항을 돌려주면 팝업 칸이 그 값으로 바뀝니다(없으면 그대로).
   * 서버 문항은 서버가 바로 저장하므로(수십 초) 결과가 저장된 상태로 들어와요. 실패하면 Error를 던집니다.
   */
  onRegenerate: (current: Exercise) => Exercise | null | Promise<Exercise | null>;
  onToast: (message: string) => void;
  t: (text: string) => string;
};

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** 칩 입력(허용 답안·꼭 담을 내용·발음 확인 단어). 엔터로 추가, ×로 삭제 */
function ChipField({ label, hint, values, onChange, addLabel, tone, t }: { label: string; hint?: string; values: Array<{ text: string; partial?: boolean }>; onChange: (next: Array<{ text: string; partial?: boolean }>) => void; addLabel: string; tone?: (value: string) => 'partial' | undefined; t: (text: string) => string }) {
  const [draft, setDraft] = useState('');
  const [adding, setAdding] = useState(false);
  const add = () => { const text = draft.trim(); if (text && !values.some((item) => item.text === text)) onChange([...values, { text, ...(tone?.(text) === 'partial' ? { partial: true } : {}) }]); setDraft(''); setAdding(false); };
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter') { event.preventDefault(); add(); } if (event.key === 'Escape') { event.stopPropagation(); setDraft(''); setAdding(false); } };
  return <div className="scope-editor__field">
    <span className="scope-editor__label">{t(label)}</span>
    <div className="scope-editor__chips">
      {values.map((item) => { const partial = item.partial || tone?.(item.text) === 'partial'; return <span key={item.text} className={`scope-editor__chip${partial ? ' is-partial' : ''}`}>{item.text}{partial && <small> · {t('부분 정답')}</small>}<button type="button" aria-label={`${item.text} ${t('삭제')}`} onClick={() => onChange(values.filter((value) => value.text !== item.text))}>×</button></span>; })}
      {adding ? <input className="scope-editor__chip-input" autoFocus value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={onKey} onBlur={add} aria-label={t(addLabel)} /> : <button type="button" className="scope-editor__chip-add" onClick={() => setAdding(true)}>+ {t(addLabel)}</button>}
    </div>
    {hint && <small className="scope-editor__hint">{t(hint)}</small>}
  </div>;
}

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="scope-editor__field"><span className="scope-editor__label">{label}</span>{children}{hint && <small className="scope-editor__hint">{hint}</small>}</label>;
}
/** 여러 줄 입력. 내용에 맞춰 높이가 늘어납니다. */
function AutoTextarea({ value, onChange, minRows = 2, ...rest }: { value: string; onChange: (value: string) => void; minRows?: number; 'aria-label'?: string; autoFocus?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const node = ref.current; if (!node) return; node.style.height = 'auto'; node.style.height = `${node.scrollHeight + 2}px`; }, [value]);
  return <textarea ref={ref} className="scope-editor__input" rows={minRows} value={value} onChange={(event) => onChange(event.target.value)} {...rest} />;
}

function speak(text: string, onToast: (message: string) => void, t: (text: string) => string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') { onToast(t('이 브라우저에서는 미리듣기를 지원하지 않아요.')); return; }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'pt-PT';
  window.speechSynthesis.speak(utterance);
}

const HAS_CHOICES: EditKind[] = ['grammarChoice', 'readChoose', 'listenChoose'];

/**
 * 교수 "문항 수정" 팝업. 과목·유형(A24 format)에 맞는 칸을 보여 줍니다(피그마 11종 + 기본형).
 * Esc·배경 클릭·취소로 닫히고, 바꾼 내용이 있으면 버릴지 먼저 묻습니다.
 */
export function ScopeExerciseEditor({ exercise, number, subject, week, mock, onSave, onClose, onRegenerate, onToast, t }: Props) {
  const [draft, setDraft] = useState<Exercise>(() => ({ ...exercise, accentPartial: exercise.accentPartial ?? true }));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  /** 다시 만들기 실패(503 등) — 다시 시도 버튼을 같이 보여 줍니다. */
  const [regenError, setRegenError] = useState('');
  const busy = saving || regenerating;
  const dialogRef = useRef<HTMLFormElement>(null);
  const initial = useRef(draft);
  const kind = editKindOf(subject, exercise);
  // 서버 AI 출제 문항: 저장 칸이 정해져 있어요(부분 정답·악센트·발음 단어·녹음 시간은 저장되지 않아 숨깁니다).
  const server = exercise.draft;
  const serverHasOptions = Boolean(server && exercise.options?.length);
  const showChoices = HAS_CHOICES.includes(kind) && (!server || serverHasOptions);
  const showAccepted = !server || acceptsAnswerList(server);
  const showMustInclude = !server || hasCriteria(server);
  // 교수 화면 언어가 영어면 t가 번역을 돌려줘요(제목처럼 숫자가 섞인 문구만 따로 맞춥니다).
  const english = t('문항') !== '문항';
  const dirty = !sameJson(draft, initial.current);
  const set = <K extends keyof Exercise>(key: K, value: Exercise[K]) => { setError(''); setDraft((current) => ({ ...current, [key]: value })); };

  const requestClose = () => { if (busy) return; if (dirty && !window.confirm(t('수정한 내용을 버릴까요?'))) return; onClose(); };
  useEffect(() => {
    // 열리면 첫 입력칸으로 포커스를 옮깁니다.
    dialogRef.current?.querySelector<HTMLElement>('input, textarea, select')?.focus();
  }, []);
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); requestClose(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  async function save() {
    if (busy) return;
    const options = (draft.options ?? []).map((item) => item.trim()).filter(Boolean);
    const next: Exercise = { ...draft, ...(showChoices ? { options } : {}) };
    if (kind === 'speakReply' || kind === 'writeRequired') next.answer = draft.exampleAnswer ?? draft.answer;
    if (kind === 'readAloud') next.answer = draft.prompt;
    if (showChoices && !options.includes(next.answer.trim())) { setError(t('정답이 선택지에 없어요.')); return; }
    if (!next.answer.trim()) { setError(t('정답을 입력해 주세요.')); return; }
    setSaving(true); setError('');
    try { await onSave(next); }
    catch (reason) { setError(reason instanceof Error ? reason.message : t('문항을 저장하지 못했어요.')); }
    finally { setSaving(false); }
  }
  async function regenerate() {
    if (busy) return;
    setRegenerating(true); setRegenError(''); setError('');
    try {
      const replaced = await onRegenerate(draft);
      if (replaced) {
        const next = { ...replaced, id: draft.id, accentPartial: replaced.accentPartial ?? true };
        setDraft(next);
        // 서버 문항은 다시 만든 결과가 이미 저장돼 있어서, 닫아도 버릴 내용이 없어요.
        if (server) initial.current = next;
      }
    } catch (reason) { setRegenError(reason instanceof Error ? reason.message : t('AI가 문항을 다시 만들지 못했어요. 잠시 후 다시 시도해 주세요.')); }
    finally { setRegenerating(false); }
  }

  const accepted = draft.acceptedAnswers ?? [];
  const toChips = (values?: string[]) => (values ?? []).map((text) => ({ text }));
  const fromChips = (values: Array<{ text: string }>) => values.map((item) => item.text);
  const answerTone = (value: string) => isAccentOnlyDifference(value, draft.answer) ? 'partial' as const : undefined;
  const instructionField = <Field label={t('학생에게 표시할 안내')}><AutoTextarea minRows={1} value={draft.instruction ?? ''} onChange={(value) => set('instruction', value)} aria-label={t('학생에게 표시할 안내')} /></Field>;
  const promptField = (label: string, multi = false) => <Field label={t(label)}>{multi ? <AutoTextarea minRows={3} value={draft.prompt} onChange={(value) => set('prompt', value)} aria-label={t(label)} /> : <input className="scope-editor__input" lang="pt" value={draft.prompt} onChange={(event) => set('prompt', event.target.value)} />}</Field>;
  const answerField = (label = '정답') => <Field label={t(label)}><input className="scope-editor__input" lang="pt" value={draft.answer} onChange={(event) => set('answer', event.target.value)} /></Field>;
  const explanationField = (label = '해설') => <Field label={t(label)}><AutoTextarea value={draft.explanation} onChange={(value) => set('explanation', value)} aria-label={t(label)} /></Field>;
  const acceptedField = showAccepted ? <ChipField label="허용 답안" hint="정답으로 인정할 다른 표현 · 학생 신고로 추가된 답도 여기에 쌓여요" values={accepted} onChange={(next) => set('acceptedAnswers', next)} addLabel="허용 답안 추가" tone={!server && draft.accentPartial ? answerTone : undefined} t={t} /> : null;
  const accentToggle = server ? null : <label className="scope-editor__toggle"><input type="checkbox" checked={draft.accentPartial !== false} onChange={(event) => set('accentPartial', event.target.checked)} /><span aria-hidden="true" className="scope-editor__switch" /><span>{t('악센트만 빠진 답은 부분 정답으로 처리 (á, ê, ã, ç)')}</span></label>;
  const options = draft.options ?? [];
  const choicesField = (vertical: boolean) => !showChoices ? null : <div className="scope-editor__field"><span className="scope-editor__label">{t('선택지')}</span><div className={`scope-editor__choices${vertical ? ' is-vertical' : ''}`}>{(options.length ? options : ['', '', '']).map((option, optionIndex) => <input key={optionIndex} className="scope-editor__input" lang="pt" value={option} aria-label={`${t('선택지')} ${optionIndex + 1}`} onChange={(event) => { const next = [...(options.length ? options : ['', '', ''])]; next[optionIndex] = event.target.value; set('options', next); }} />)}{options.length < 4 && <button type="button" className="scope-editor__chip-add" onClick={() => set('options', [...(options.length ? options : ['', '', '']), ''])}>+ {t('선택지 추가')}</button>}</div></div>;
  const listenButton = (text: string) => <button type="button" className="scope-editor__listen" onClick={() => speak(text, onToast, t)}>▶ {t('미리듣기')}</button>;

  let fields: ReactNode;
  switch (kind) {
    case 'grammarText': fields = <>{instructionField}{promptField('문제 문장')}{answerField()}{acceptedField}{accentToggle}{explanationField()}</>; break;
    case 'grammarChoice': fields = <>{instructionField}{promptField('문제 문장')}{choicesField(false)}{answerField()}{showChoices ? null : acceptedField}{explanationField()}</>; break;
    case 'readChoose': fields = <>{instructionField}<Field label={t('읽을 글')}><AutoTextarea minRows={4} value={draft.passage ?? draft.prompt} onChange={(value) => { set('passage', value); set('prompt', value); }} aria-label={t('읽을 글')} /></Field><Field label={t('질문')}><input className="scope-editor__input" value={draft.question ?? ''} onChange={(event) => set('question', event.target.value)} /></Field>{choicesField(true)}{answerField()}{explanationField()}</>; break;
    case 'findInfo': fields = <>{instructionField}{server && draft.passage !== undefined && <Field label={t('읽을 글')}><AutoTextarea minRows={4} value={draft.passage} onChange={(value) => { set('passage', value); set('prompt', value); }} aria-label={t('읽을 글')} /></Field>}<Field label={t('질문')}><input className="scope-editor__input" value={draft.question ?? draft.prompt} onChange={(event) => set('question', event.target.value)} /></Field>{answerField()}{acceptedField}{accentToggle}{explanationField()}</>; break;
    // 서버 문항의 "꼭 담을 내용"은 채점 기준(grading.criteria) 한 줄씩이에요. 그래서 따로 있던 "AI 채점 기준" 칸은 서버 문항에서 숨깁니다.
    case 'writeRequired': fields = <>{instructionField}{promptField('Boo 질문')}{showMustInclude && <ChipField label={server ? 'AI 채점 기준' : '꼭 담을 내용'} hint={server ? '한 줄이 채점 기준 하나예요.' : undefined} values={toChips(draft.mustInclude)} onChange={(next) => set('mustInclude', fromChips(next))} addLabel={server ? '기준 추가' : '내용 추가'} t={t} />}<Field label={t('예시 답안')}><input className="scope-editor__input" lang="pt" value={draft.exampleAnswer ?? draft.answer} onChange={(event) => set('exampleAnswer', event.target.value)} /></Field>{!server && <Field label={t('AI 채점 기준')}><AutoTextarea minRows={3} value={draft.rubric ?? ''} onChange={(value) => set('rubric', value)} aria-label={t('AI 채점 기준')} /></Field>}{explanationField()}</>; break;
    case 'readAloud': fields = <>{instructionField}{promptField('읽을 문장')}{!server && <ChipField label="발음 확인 단어" values={toChips(draft.pronunciationWords)} onChange={(next) => set('pronunciationWords', fromChips(next))} addLabel="단어 추가" t={t} />}{!server && <Field label={t('녹음 시간')}><span className="scope-editor__inline"><input className="scope-editor__input scope-editor__input--short" type="number" min={5} max={120} value={draft.recordLimitSec ?? 15} onChange={(event) => set('recordLimitSec', Math.max(5, Math.min(120, Number(event.target.value) || 15)))} /><span>{t('초까지 (최대 120초)')}</span></span></Field>}{explanationField('발음 팁')}</>; break;
    case 'speakReply': fields = <>{instructionField}<Field label={t('Boo 질문 (음성)')}><span className="scope-editor__inline"><input className="scope-editor__input" lang="pt" value={draft.audioText ?? draft.prompt} onChange={(event) => { set('audioText', event.target.value); set('prompt', event.target.value); }} />{listenButton(draft.audioText ?? draft.prompt)}</span></Field>{showMustInclude && <ChipField label={server ? 'AI 채점 기준' : '꼭 쓸 표현'} hint={server ? '한 줄이 채점 기준 하나예요.' : undefined} values={toChips(draft.mustInclude)} onChange={(next) => set('mustInclude', fromChips(next))} addLabel={server ? '기준 추가' : '표현 추가'} t={t} />}<Field label={t('예시 답안')}><input className="scope-editor__input" lang="pt" value={draft.exampleAnswer ?? draft.answer} onChange={(event) => set('exampleAnswer', event.target.value)} /></Field>{explanationField()}</>; break;
    case 'listenChoose': fields = <>{instructionField}<Field label={t('들려줄 문장')}><span className="scope-editor__inline"><input className="scope-editor__input" lang="pt" value={draft.audioText ?? draft.prompt} onChange={(event) => { set('audioText', event.target.value); set('prompt', event.target.value); }} />{listenButton(draft.audioText ?? draft.prompt)}</span></Field><Field label={t('질문')}><input className="scope-editor__input" value={draft.question ?? ''} onChange={(event) => set('question', event.target.value)} /></Field>{choicesField(true)}{answerField()}{explanationField()}</>; break;
    default: fields = <>{instructionField}{promptField('문제 문장', true)}{answerField()}{explanationField()}</>;
  }

  return <div className="scope-editor-backdrop" onClick={requestClose}>
    <form ref={dialogRef} className="scope-editor" role="dialog" aria-modal="true" aria-labelledby="scope-editor-title" onClick={(event) => event.stopPropagation()} onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <header className="scope-editor__head">
        <div><span className="scope-editor__eyebrow">{english ? `Week ${week}` : `${week}주차`} / {t(subject)}</span><h2 id="scope-editor-title">{english ? `Edit question ${number}` : `문항 ${number} 수정`}</h2></div>
        {/* 문항 유형은 바꿀 수 없어요(세트는 정해진 유형 5개여야 게시됩니다). 서버 문항은 template_id를 같이 보여 줍니다. */}
        <span className="scope-editor__type" title={t('문항 유형은 바꿀 수 없어요.')}>{t(typeLabelOf(exercise))}{server?.templateId && <small className="scope-editor__template">{server.templateId}</small>}</span>
      </header>
      {mock && <MockDataNotice variant="inline" t={t} />}
      <fieldset className="scope-editor__body" disabled={busy}>{fields}</fieldset>
      {regenerating && <p className="scope-editor__status" role="status">{t('AI가 이 문항을 다시 만들고 있어요. 수십 초 걸릴 수 있어요.')}</p>}
      {regenError && <p className="form-error scope-editor__error" role="alert">{regenError} <button type="button" className="scope-editor__retry" onClick={() => void regenerate()}>{t('다시 시도')}</button></p>}
      {error && <p className="form-error scope-editor__error" role="alert">{error}</p>}
      <footer className="scope-editor__foot">
        <button type="button" className="btn-ghost scope-editor__regen" disabled={busy} onClick={() => void regenerate()}>{regenerating ? t('다시 만드는 중…') : <>↻ {t('이 문항만 AI로 다시 만들기')}</>}</button>
        <div className="scope-editor__actions"><button type="button" className="btn-ghost" disabled={busy} onClick={requestClose}>{t('취소')}</button><button type="submit" className="scope-editor__save" disabled={busy}>{saving ? t('저장하는 중…') : t('수정 저장')}</button></div>
      </footer>
    </form>
  </div>;
}

