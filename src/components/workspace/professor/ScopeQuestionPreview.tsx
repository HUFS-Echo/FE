import { useCallback, type RefObject } from 'react';
import { GrammarAnswer, GrammarPrompt, mapGrammarQuestion } from '../student/ReadingPractice';
import { WritingAnswer, WritingPrompt, mapWritingQuestion } from '../student/WritingPractice';
import { SpeakingAnswer, SpeakingPrompt, mapSpeakingQuestion } from '../student/SpeakingPractice';
import { editKindOf, previewQuestion, typeLabelOf, type Exercise, type ScopeSubject } from './scopeExercise';
import '../student/WritingPractice.css';
import '../student/SpeakingPractice.css';

type Props = {
  subject: ScopeSubject;
  exercises: Exercise[];
  index: number;
  onIndexChange: (index: number) => void;
  onEdit: () => void;
  onDelete: () => void;
  /** 서버 AI 출제 세트는 문항 수가 정해져 있어 삭제가 없어요("이 문항만 AI로 다시 만들기"를 씁니다). */
  canDelete?: boolean;
  /** 게시된 범위는 문항을 바꿀 수 없어요. */
  locked: boolean;
  editButtonRef: RefObject<HTMLButtonElement>;
  t: (text: string) => string;
  language: 'ko' | 'en';
};

const pad = (value: number) => String(value).padStart(2, '0');

/**
 * 교수 "문제 미리보기". 학생 연습 화면의 제시문·답안 컴포넌트를 그대로 써서 학생이 보는 모습과 같게 보여 줍니다.
 * 미리보기 안의 입력칸·보기는 눌러도 아무 일이 없어요(inert + pointer-events: none).
 */
export function ScopeQuestionPreview({ subject, exercises, index, onIndexChange, onEdit, onDelete, canDelete = true, locked, editButtonRef, t, language }: Props) {
  // React 18은 inert 속성을 모르므로 직접 붙입니다(키보드 포커스·클릭이 미리보기 안으로 들어가지 않게).
  const inertRef = useCallback((node: HTMLDivElement | null) => { node?.setAttribute('inert', ''); }, []);
  if (!exercises.length) return <section className="prof-card scope-preview scope-preview--empty" aria-label={t('문제 미리보기')}><h2>{t('문제 미리보기')}</h2><p>{t('AI로 연습을 만들면 학생에게 보이는 모습이 여기에 나와요.')}</p></section>;
  const safeIndex = Math.min(index, exercises.length - 1);
  const exercise = exercises[safeIndex];
  const kind = editKindOf(subject, exercise);
  const question = previewQuestion(exercise, safeIndex, kind);
  const total = exercises.length;
  const lockedTitle = locked ? t('게시된 범위는 문항을 바꿀 수 없어요.') : undefined;
  let body: JSX.Element;
  if (subject === '포르투갈어 문법') {
    const item = mapGrammarQuestion(question, safeIndex);
    body = <div className="grammar-practice scope-preview__student"><header className="grammar-practice__heading"><span className="grammar-practice__step">{pad(safeIndex + 1)} <i>/</i> {pad(total)}</span><h1>{item.label}</h1><p>{item.instruction}</p></header><GrammarPrompt question={item} index={safeIndex} /><GrammarAnswer question={item} value="" /></div>;
  } else if (subject === '포르투갈어 읽기와 쓰기') {
    const item = mapWritingQuestion(question, safeIndex);
    body = <div className="writing-flow scope-preview__student"><span className="scope-preview__step">{pad(safeIndex + 1)} / {pad(total)}</span><header className="writing-flow__heading"><h1>{item.label}</h1><p>{item.instruction}</p></header><WritingPrompt question={item} /><WritingAnswer question={item} value="" /></div>;
  } else {
    const item = mapSpeakingQuestion(question, safeIndex);
    body = <div className="writing-flow conversation-flow scope-preview__student"><span className="scope-preview__step">{pad(safeIndex + 1)} / {pad(total)}</span><header className="writing-flow__heading"><h1>{item.label}</h1><p>{item.instruction}</p></header><SpeakingPrompt question={item} playing={false} onPlay={() => undefined} /><SpeakingAnswer question={item} value="" record={{ recording: false, seconds: 0, recorded: false, onToggle: () => undefined }} /></div>;
  }
  return <section className="prof-card scope-preview" aria-label={t('문제 미리보기')}>
    <header className="scope-preview__head">
      <h2>{t('문제 미리보기')}</h2>
      <span className="scope-preview__meta">{t(typeLabelOf(exercise))} · {safeIndex + 1} / {total}</span>
      {/* 게시한 세트는 학생 풀이·채점 기록이 있어 고칠 수 없어요. 버튼을 숨기고 이유만 보여 줍니다. */}
      {canDelete && !locked && <button type="button" className="scope-preview__delete" onClick={onDelete}>{t('삭제')}</button>}
    </header>
    <div className="scope-preview__panel" ref={inertRef} aria-label={language === 'en' ? 'Student view preview' : '학생 화면 미리보기'}>{body}</div>
    <footer className="scope-preview__foot">
      <div className="scope-preview__nav"><button type="button" className="btn-ghost" disabled={safeIndex === 0} onClick={() => onIndexChange(safeIndex - 1)}>← {t('이전')}</button><button type="button" className="btn-ghost" disabled={safeIndex >= total - 1} onClick={() => onIndexChange(safeIndex + 1)}>{t('다음')} →</button></div>
      {locked ? <small className="scope-preview__locked">{lockedTitle}</small> : <button type="button" ref={editButtonRef} className="scope-preview__edit" onClick={onEdit}>{t('문항 수정')}</button>}
    </footer>
  </section>;
}
