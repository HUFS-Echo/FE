import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { getExerciseTypes, getProfessorCourses } from '../../../api/profCourses';
import { getMaterials, uploadMaterial } from '../../../api/materials';
import { createScope, generateExercises as requestExercises, getScope, getScopes, publishScope, updateScope } from '../../../api/scopes';
import { ApiError } from '../../../api/client';
import type { ExerciseType, ProfCourses, Question, ScopeList, ScopeStatus } from '../../../api/types';
import { useApi, ApiEmptyState, ApiErrorState, ApiLoadingState } from '../../../api/useApi';
import { useProfFilters } from './ProfFilterContext';
import { useProfessorLanguage } from './ProfessorLanguageContext';
import { ScopeListCard } from './ScopeLibrary';
import { DEMO_REFERENCE_DATE } from '../../../api/mockDate';
import { getScopeStatusLabel } from '../../../lib/statusLabels';
type Props = { onNavigate: (path: string) => void; onToast: (message: string) => void; editScopeId?: number; externalError?: Error | null; onRetryExternal?: () => void };
type Subject = '포르투갈어 문법' | '포르투갈어 읽기와 쓰기' | '포르투갈어 회화';
type Exercise = { id: string; prompt: string; answer: string; explanation: string; page: number; options?: string[] };
const subjectForCourse: Record<'grammar' | 'writing' | 'speaking', Subject> = { grammar: '포르투갈어 문법', writing: '포르투갈어 읽기와 쓰기', speaking: '포르투갈어 회화' };
const courseIdForSubject: Record<Subject, number> = { '포르투갈어 문법': 1, '포르투갈어 읽기와 쓰기': 2, '포르투갈어 회화': 3 };
const exerciseTypeForSubject: Record<Subject, ExerciseType> = { '포르투갈어 문법': 'GRAMMAR', '포르투갈어 읽기와 쓰기': 'READING_WRITING', '포르투갈어 회화': 'SPEAKING' };
const courseForSubject: Record<Subject, 'grammar' | 'writing' | 'speaking'> = { '포르투갈어 문법': 'grammar', '포르투갈어 읽기와 쓰기': 'writing', '포르투갈어 회화': 'speaking' };
const initialTopic: Record<Subject, string> = { '포르투갈어 문법': '집과 방의 동사·성수 일치', '포르투갈어 읽기와 쓰기': '포르투갈 타일과 집 안 공간 읽기·쓰기', '포르투갈어 회화': '집 안 공간을 묻고 답하기' };
const initialPages: Record<Subject, [number, number]> = { '포르투갈어 문법': [29, 30], '포르투갈어 읽기와 쓰기': [93, 93], '포르투갈어 회화': [48, 49] };
const questionsForApi = (exercises: Exercise[]): Question[] => exercises.map((item, index) => ({ questionId: Number(item.id.replace(/\D/g, '')) || index + 1, format: 'MULTIPLE_CHOICE', sentence: item.prompt, answer: item.answer, choices: item.options ?? null, explanation: item.explanation, sourcePage: item.page }));
const exerciseFromQuestion = (question: Question, index: number): Exercise => ({ id: String(question.questionId || index + 1), prompt: question.sentence, answer: question.answer, explanation: question.explanation ?? '', page: question.sourcePage ?? 1, ...(question.choices ? { options: question.choices } : {}) });
/** 쪽 번호 입력. type="number"는 React가 "01" 같은 앞자리 0을 지우지 못해서(값이 같다고 봄) 직접 숫자만 받습니다. */
function PageNumberInput({ label, value, onCommit }: { label: string; value: number; onCommit: (next: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <label className="form-label">{label}<input type="text" inputMode="numeric" pattern="[0-9]*" value={draft ?? String(value)}
    onChange={(event) => { const digits = event.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 5); setDraft(digits); if (digits) onCommit(Number(digits)); }}
    onBlur={() => setDraft(null)}/></label>;
}
export function ScopeBuilder({ onNavigate, onToast, editScopeId, externalError, onRetryExternal }: Props) {
  const { filters, setFilters } = useProfFilters(); const { t, language } = useProfessorLanguage();
  const defaultSubject: Subject = subjectForCourse[filters.course] ?? '포르투갈어 문법';
  const [subject, setSubject] = useState<Subject>(defaultSubject);
  const courseId = courseIdForSubject[subject]; const sectionId = Number(filters.section); const exerciseType = exerciseTypeForSubject[subject];
  const professorCoursesApi = useApi<ProfCourses>(() => getProfessorCourses(), []);
  const materialsApi = useApi(() => getMaterials(), []);
  const typesApi = useApi(() => getExerciseTypes(courseId), [courseId]);
  const scopeApi = useApi(() => editScopeId ? getScope(editScopeId) : Promise.resolve(null), [editScopeId]);
  const [scopeListRetry, setScopeListRetry] = useState(0); const [scopeListError, setScopeListError] = useState<Error | null>(null); const [scopeListData, setScopeListData] = useState<ScopeList | null>(null);
  const handleScopeListError = useCallback((error: Error | null) => setScopeListError(error), []);
  const handleScopeListData = useCallback((data: ScopeList | null) => setScopeListData(data), []);
  const apiError = externalError ?? professorCoursesApi.error ?? materialsApi.error ?? typesApi.error ?? scopeApi.error ?? scopeListError;
  const retryAllData = () => { onRetryExternal?.(); professorCoursesApi.retry(); materialsApi.retry(); typesApi.retry(); scopeApi.retry(); setScopeListError(null); setScopeListRetry((value) => value + 1); };
  const materials = materialsApi.data?.materials ?? [];
  const [materialId, setMaterialId] = useState(1); const selectedMaterial = materials.find((material) => material.materialId === materialId) ?? materials[0];
  const safeSubject = subject in initialPages ? subject : '포르투갈어 문법';
  const [week, setWeek] = useState(filters.week); const [from, setFrom] = useState(initialPages[safeSubject][0]); const [to, setTo] = useState(initialPages[safeSubject][1]);
  const [topic, setTopic] = useState(initialTopic[safeSubject]); const [chosen, setChosen] = useState<string[]>([initialTopic[safeSubject]]);
  const [fileName, setFileName] = useState('Português_A1_2026.pdf'); const [exercises, setExercises] = useState<Exercise[]>([]);
  const [scopeId, setScopeId] = useState<number | null>(editScopeId ?? null); const [scopeStatus, setScopeStatus] = useState<ScopeStatus | null>(null); const [busy, setBusy] = useState(false); const [uploadBusy, setUploadBusy] = useState(false);
  const [edit, setEdit] = useState<Exercise | null>(null); const [showPublish, setShowPublish] = useState(false); const [drag, setDrag] = useState(false); const [showAll, setShowAll] = useState(false); const [showGeneratedPreview, setShowGeneratedPreview] = useState(false);
  const hydratedWeek = useRef<string | null>(null);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const previewExercises = showAll ? exercises : exercises.slice(0, 3);
  const pageCount = selectedMaterial?.pageCount ?? 0;
  const rangeError = from > to ? t('시작 쪽은 끝 쪽보다 클 수 없어요.')
    : from < 1 ? t('쪽 번호는 1쪽부터 선택할 수 있어요.')
    : pageCount > 0 && to > pageCount ? (language === 'en' ? `Choose a page between 1 and ${pageCount} in the PDF.` : `PDF의 1–${pageCount}쪽 범위에서 선택해 주세요.`)
    : '';
  const selectedCourseData = professorCoursesApi.data?.courses.find((course) => course.courseId === courseId);
  const selectedWeekData = selectedCourseData?.weeks.find((item) => item.week === week);
  const currentWeekScope = scopeListData?.scopes.find((item) => item.week === week);
  const currentScopeStatus = currentWeekScope?.status ?? scopeStatus;
  const isPublishedScope = currentScopeStatus === 'IN_PROGRESS' || currentScopeStatus === 'SCHEDULED';
  const openDate = (value?: string) => value ? `${value.slice(5, 7)}.${value.slice(8, 10)}` : '';
  const isFutureWeek = Boolean(selectedWeekData?.startDate && selectedWeekData.startDate > DEMO_REFERENCE_DATE);
  const studentCount = scopeListData?.studentCount;
  useEffect(() => { const next = subjectForCourse[filters.course]; if (next !== subject) setSubject(next); }, [filters.course, subject]);
  useEffect(() => { const refresh = () => professorCoursesApi.retry(); window.addEventListener('hufs-demo-change', refresh); return () => window.removeEventListener('hufs-demo-change', refresh); }, [professorCoursesApi.retry]);
  useEffect(() => { if (filters.week !== week) setWeek(filters.week); }, [filters.week, week]);
  useEffect(() => {
    if (editScopeId) return;
    const key = `${courseId}:${sectionId}:${week}`;
    if (hydratedWeek.current === key) return;
    hydratedWeek.current = key;
    let cancelled = false;
    void getScopes(courseId, sectionId).then(async (list) => {
      if (cancelled) return;
      setScopeListData(list);
      const existing = list.scopes.find((item) => item.week === week);
      if (!existing) {
        setScopeId(null); setScopeStatus(null); setFrom(initialPages[safeSubject][0]); setTo(initialPages[safeSubject][1]);
        setTopic(initialTopic[safeSubject]); setChosen([initialTopic[safeSubject]]); setExercises([]); setShowGeneratedPreview(false);
        return;
      }
      const detail = await getScope(existing.scopeId);
      if (cancelled || !detail) return;
      setScopeId(detail.scopeId); setScopeStatus(detail.status); setFrom(detail.startPage); setTo(detail.endPage);
      setTopic(detail.title); setChosen([detail.title]); setMaterialId(detail.materialId); setExercises(detail.questions.map(exerciseFromQuestion));
      setShowGeneratedPreview(detail.questions.length > 0);
    }).catch((reason: unknown) => { if (!cancelled) onToast(reason instanceof Error ? reason.message : '학습 범위를 불러오지 못했어요.'); });
    return () => { cancelled = true; };
  }, [courseId, sectionId, week, editScopeId]);
  useEffect(() => { if (!scopeApi.data || !editScopeId) return; const scope = scopeApi.data; setScopeId(scope.scopeId); setScopeStatus(scope.status); setSubject(scope.courseId === 2 ? '포르투갈어 읽기와 쓰기' : scope.courseId === 3 ? '포르투갈어 회화' : '포르투갈어 문법'); setWeek(scope.week); setFrom(scope.startPage); setTo(scope.endPage); setTopic(scope.title); setChosen([scope.title]); setMaterialId(scope.materialId); setExercises(scope.questions.map(exerciseFromQuestion)); setShowGeneratedPreview(scope.questions.length > 0); }, [scopeApi.data, editScopeId]);
  useEffect(() => { if (!selectedMaterial) return; setFileName(selectedMaterial.fileName); setMaterialId(selectedMaterial.materialId); }, [selectedMaterial?.materialId]);
  useEffect(() => {
    if (!scopeId || !exercises.length || editScopeId || scopeStatus === 'IN_PROGRESS' || scopeStatus === 'SCHEDULED' || currentWeekScope?.status === 'IN_PROGRESS' || currentWeekScope?.status === 'SCHEDULED') return;
    const timer = window.setTimeout(() => {
      void updateScope(scopeId, { scopeId, courseId, sectionId, week, materialId, startPage: from, endPage: to, title: chosen.join(' · ') || topic, exerciseType, questions: questionsForApi(exercises), updatedAt: new Date().toISOString() }).catch((reason: unknown) => onToast(reason instanceof Error ? reason.message : '임시 저장하지 못했어요.'));
    }, 500);
    return () => window.clearTimeout(timer);
  }, [scopeId, scopeStatus, currentWeekScope?.status, exercises, courseId, sectionId, week, materialId, from, to, chosen, topic, exerciseType, editScopeId]);
  function selectExerciseType(next: Subject) { setSubject(next); setFilters((current) => ({ ...current, course: courseForSubject[next] })); }
  async function upload(file?: File) {
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) { onToast(t('PDF 파일만 선택할 수 있어요.')); return; }
    setUploadBusy(true);
    try { const material = await uploadMaterial(file); setFileName(material.fileName); setMaterialId(material.materialId); materialsApi.retry(); onToast(t('강의자료를 올렸어요.')); }
    catch (error) { const reason = error instanceof Error ? error : new Error('강의자료를 올리지 못했어요.'); onToast(reason.message); }
    finally { setUploadBusy(false); }
  }
  async function generate() {
    if (currentWeekScope && exercises.length > 0 && !confirmRegenerate) { setConfirmRegenerate(true); return; }
    setConfirmRegenerate(false);
    if (rangeError) { onToast(rangeError); return; }
    if (!materialId) { onToast(t('먼저 강의자료를 선택해 주세요.')); return; }
    setBusy(true);
    try {
      const generated = await requestExercises({ courseId, materialId, startPage: from, endPage: to, exerciseType, count: 5, sectionId, week, title: chosen.join(' · ') || topic });
      const nextExercises = generated.questions.map((question, index) => ({ id: String(index + 1), prompt: question.sentence, answer: question.answer, explanation: question.explanation ?? '', page: question.sourcePage ?? from, ...(question.choices ? { options: question.choices } : {}) }));
      const latestScopes = await getScopes(courseId, sectionId);
      setScopeListData(latestScopes);
      const existing = latestScopes.scopes.find((scope) => scope.week === week);
      const preservedTitle = existing ? topic : generated.scopeTitle;
      if (existing) {
        setScopeId(existing.scopeId); setScopeStatus(existing.status);
      } else {
        try {
          const created = await createScope({ courseId, sectionId, week, materialId, startPage: from, endPage: to, exerciseType, title: generated.scopeTitle, questions: questionsForApi(nextExercises) });
          setScopeId(created.scopeId); setScopeStatus(created.status);
        } catch (error) {
          if (!(error instanceof ApiError) || error.code !== 409) throw error;
          const refreshedScopes = await getScopes(courseId, sectionId);
          const racedScope = refreshedScopes.scopes.find((scope) => scope.week === week);
          if (!racedScope) throw error;
          setScopeListData(refreshedScopes); setScopeId(racedScope.scopeId); setScopeStatus(racedScope.status);
        }
      }
      setExercises(nextExercises); setTopic(preservedTitle); setChosen([preservedTitle]); setShowAll(false); setShowGeneratedPreview(true);
      onToast(t('AI가 연습 예시를 만들었어요.'));
    } catch (error) { const reason = error instanceof Error ? error : new Error('연습 문제를 만들지 못했어요.'); onToast(t(reason.message)); }
    finally { setBusy(false); }
  }
  async function publish(event: FormEvent) {
    event.preventDefault(); if (rangeError || !exercises.length) return;
    setBusy(true);
    try {
      const latestScopes = await getScopes(courseId, sectionId);
      setScopeListData(latestScopes);
      let existing = latestScopes.scopes.find((scope) => scope.week === week);
      let currentScopeId = existing?.scopeId ?? null;
      let savedStatus: ScopeStatus | null = existing?.status ?? null;
      if (!currentScopeId) {
        const created = await createScope({ courseId, sectionId, week, materialId, startPage: from, endPage: to, exerciseType, title: chosen.join(' · ') || topic, questions: questionsForApi(exercises) });
        currentScopeId = created.scopeId; savedStatus = created.status; setScopeId(currentScopeId); setScopeStatus(created.status);
      } else {
        setScopeId(currentScopeId); setScopeStatus(savedStatus);
      }
      await updateScope(currentScopeId, { scopeId: currentScopeId, courseId, sectionId, week, materialId, startPage: from, endPage: to, title: chosen.join(' · ') || topic, exerciseType, questions: questionsForApi(exercises), updatedAt: new Date().toISOString() });
      if (savedStatus === 'IN_PROGRESS' || savedStatus === 'SCHEDULED') {
        setShowPublish(false);
        onToast(t('수정 내용을 반영했어요.'));
        return;
      }
      const result = await publishScope(currentScopeId);
      const opensOn = openDate(result.opensAt ?? selectedWeekData?.startDate);
      setShowPublish(false);
      onToast(result.status === 'IN_PROGRESS' ? t('학습 범위를 게시했어요.') : language === 'en' ? `Scheduled to be published on ${opensOn}.` : `${opensOn}에 공개되도록 예약했어요.`);
      onNavigate('/prof/scope/new');
    } catch (error) { const reason = error instanceof Error ? error : new Error('학습 범위를 게시하지 못했어요.'); onToast(t(reason.message)); }
    finally { setBusy(false); }
  }
  function updateExercise(key: keyof Exercise, value: string) { if (!edit) return; setEdit({ ...edit, [key]: key === 'page' ? Number(value) : value }); }
  const glossaryText = t('교수 용어집: 정관사=o/a · 부정관사=um/uma');
  const visibleExplanation = edit && edit.explanation.includes(glossaryText) ? edit.explanation : edit ? `${edit.explanation ? `${edit.explanation} ` : ''}${glossaryText}` : '';
  function updateExplanation(value: string) {
    const suffixStart = value.lastIndexOf(glossaryText);
    const explanation = suffixStart >= 0 && suffixStart + glossaryText.length === value.length ? value.slice(0, suffixStart).trimEnd() : value;
    updateExercise('explanation', explanation);
  }
  return <div className="prof-page scope-builder">
    {apiError && <ApiErrorState error={apiError} onRetry={retryAllData}/>}
    {!apiError && (professorCoursesApi.loading || materialsApi.loading || typesApi.loading || (editScopeId && scopeApi.loading)) && <ApiLoadingState label={t('학습 범위를 불러오는 중…')}/>}
    <header className="prof-page-head"><div><span className="eyebrow">SCOPE STUDIO · P2</span><h1>{t('학습 범위 설정')}</h1><p>{language === 'en' ? `Set the scope and exercises for ${t(subject)}, Section ${filters.section}. Preview the student view.` : `${subject} · ${filters.section}분반 범위와 연습을 설정하고 학생 화면을 미리 봅니다.`}</p></div>{selectedWeekData && <span className="tag">{getScopeStatusLabel(selectedWeekData.status, language)}</span>}</header>
    <div className="scope-layout"><section className="scope-form-col">
      {showGeneratedPreview && exercises.length > 0 ? <div className="scope-preview-step"><div className="prof-card student-preview-card"><div className="section-title"><div><span className="eyebrow">STUDENT PREVIEW</span><h2>{t('학생 화면 미리보기')}</h2></div><span className="tag">{week}주차</span></div><div className="student-preview-head"><span>{t('이번 주 범위')}</span><b>{t(subject)}</b><small>{language === 'en' ? `PDF pages ${from}${to !== from ? `–${to}` : ''} · ${t(chosen.join(' · ') || topic)}` : `PDF ${from}${to !== from ? `–${to}` : ''}쪽 · ${chosen.join(' · ') || topic}`}</small></div><div className="preview-practice-head"><b>{t('첫 연습 세트')}</b><span className="ai-pill">✦ AI</span></div><p className="preview-intro">{subject === '포르투갈어 문법' ? t('집과 방의 문법 표현을 다섯 가지 유형으로 연습해요.') : subject === '포르투갈어 읽기와 쓰기' ? t('포르투갈 타일과 집 안 공간에 관한 글을 읽고 핵심 정보를 찾아 답해요.') : t('집 안 공간을 묻고 답하는 회화 5문항을 연습해요.')}</p><div className="exercise-list">{previewExercises.map((ex, i) => <article key={ex.id}><div><b>{String(i + 1).padStart(2, '0')}</b><span>{t(ex.prompt)}</span></div><small>{language === 'en' ? `PDF evidence · p. ${ex.page}` : `PDF ${ex.page}쪽 근거`}</small><button type="button" onClick={() => setEdit(ex)}>{t('수정')}</button><button type="button" onClick={() => setExercises((items) => items.filter((item) => item.id !== ex.id))}>{t('삭제')}</button></article>)}</div>{exercises.length > 3 && <button type="button" className="preview-toggle" aria-expanded={showAll} onClick={() => setShowAll((value) => !value)}>{t(showAll ? '접기' : '전체 보기')} {showAll ? '' : `(${exercises.length})`}</button>}</div>{currentWeekScope && <button type="button" className="btn-ghost regenerate-trigger" onClick={() => setConfirmRegenerate(true)}>{language === 'en' ? 'Regenerate with AI' : 'AI로 연습 다시 만들기'}</button>}<button type="button" className="btn-solid publish-trigger" disabled={!!apiError || !!rangeError || !exercises.length || busy || studentCount == null} onClick={() => setShowPublish(true)}>{t('학습 범위 확정하고 게시 →')}</button><p className="autosave-note">{t('작성 중인 내용은 자동 저장됩니다.')}</p></div> : <>
        <div className="prof-card scope-step"><div className="scope-step__title"><i>1</i><div><b>{t('강의자료')}</b><small>{t('PDF 파일과 페이지를 선택해요.')}</small></div></div>
          {materialsApi.loading ? <ApiLoadingState label={t('강의자료를 불러오는 중…')}/> : materialsApi.error ? null : materials.length ? <div className="pdf-file-card"><span className="pdf-icon">PDF</span><span><b>{fileName || selectedMaterial?.fileName}</b><small>{selectedMaterial ? `${selectedMaterial.pageCount}쪽 · ${t('최근 사용')}` : language === 'en' ? 'Recently used' : t('최근 사용')}</small></span><label className="text-link">{t('변경')}<input type="file" accept="application/pdf" onChange={(event) => void upload(event.target.files?.[0])}/></label></div> : <ApiEmptyState message={t('등록된 강의자료가 없어요. PDF를 올려 주세요.')}/ >}
          <label className={`pdf-drop ${drag ? 'is-drag' : ''}`} onDragOver={(event) => { event.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(event) => { event.preventDefault(); setDrag(false); void upload(event.dataTransfer.files[0]); }}>{uploadBusy ? t('강의자료를 올리는 중…') : <>{t('PDF를 여기에 놓거나')} <b>{t('새 PDF 올리기')}</b></>}<input type="file" accept="application/pdf" onChange={(event) => void upload(event.target.files?.[0])}/></label>
        </div>
        <div className="prof-card scope-step"><div className="scope-step__title"><i>2</i><div><b>{t('주차·쪽 범위')}</b><small>{pageCount > 0 ? (language === 'en' ? `Choose any range within the PDF's ${pageCount} pages.` : `PDF ${pageCount}쪽 안에서 원하는 범위를 정해요.`) : t('원하는 쪽 범위를 정해요.')}</small></div></div>
          <label className="form-label">{t('주차')}<select value={week} onChange={(event) => { const value = Number(event.target.value); setWeek(value); setFilters((current) => ({ ...current, week: value })); }}>{(selectedCourseData?.weeks ?? []).map((item) => <option key={item.week} value={item.week}>{language === 'en' ? `Week ${item.week} · ${getScopeStatusLabel(item.status, language)}` : `${item.week}주차 · ${getScopeStatusLabel(item.status, language)}`}</option>)}</select></label>
          <div className="page-range-fields"><PageNumberInput label={t('시작 쪽')} value={from} onCommit={setFrom}/><span>—</span><PageNumberInput label={t('끝 쪽')} value={to} onCommit={setTo}/></div>{rangeError && <p className="form-error">{rangeError}</p>}
          <div className="exercise-type-picker"><span className="form-label">{t('문제 유형 선택')}</span>{typesApi.loading ? <ApiLoadingState label={t('문제 유형을 불러오는 중…')}/> : typesApi.error ? null : typesApi.data?.types.length ? <><div className="exercise-type-picker__options" role="group" aria-label={t('문제 유형 선택')}><button type="button" className={subject === '포르투갈어 문법' ? 'is-selected' : ''} aria-pressed={subject === '포르투갈어 문법'} onClick={() => selectExerciseType('포르투갈어 문법')}>{t('문법')}</button><button type="button" className={subject === '포르투갈어 읽기와 쓰기' ? 'is-selected' : ''} aria-pressed={subject === '포르투갈어 읽기와 쓰기'} onClick={() => selectExerciseType('포르투갈어 읽기와 쓰기')}>{t('작문 독해')}</button><button type="button" className={subject === '포르투갈어 회화' ? 'is-selected' : ''} aria-pressed={subject === '포르투갈어 회화'} onClick={() => selectExerciseType('포르투갈어 회화')}>{t('회화')}</button></div><small>{t('선택한 유형에 맞춰 과목과 연습 문제를 설정합니다.')}</small></> : <ApiEmptyState message={t('선택할 수 있는 문제 유형이 없어요.')}/>}</div>
        </div><button type="button" className="btn-solid scope-generate" disabled={busy || !!apiError || !!rangeError || materialsApi.loading || typesApi.loading || !materials.length} onClick={() => { if (currentWeekScope && exercises.length) setConfirmRegenerate(true); else void generate(); }}>{busy ? t('AI가 연습을 만들고 있어요…') : t(currentWeekScope && exercises.length ? '✦ AI로 연습 다시 만들기' : '✦ AI로 연습 만들기')}</button>
      </>}
      {scopeApi.loading && editScopeId && <ApiLoadingState label={t('학습 범위를 불러오는 중…')}/>}
    </section><section className="scope-student-col"><ScopeListCard key={`${courseId}-${sectionId}`} refreshToken={scopeListRetry} onErrorChange={handleScopeListError} onDataChange={handleScopeListData} onNavigate={onNavigate}/></section></div>
    {edit && <div className="modal-backdrop" onClick={() => setEdit(null)}><section className="simple-modal scope-edit-modal" role="dialog" aria-modal="true" aria-label={t('연습 편집')} onClick={(event) => event.stopPropagation()}><button type="button" className="modal-close" onClick={() => setEdit(null)}>×</button><span className="ai-pill">{t('AI 연습 수정')}</span><h2>{t('연습 내용 편집')}</h2><label className="form-label">{t('문장')}<textarea rows={3} value={edit.prompt} onChange={(event) => updateExercise('prompt', event.target.value)}/></label><label className="form-label">{t('정답')}<input value={edit.answer} onChange={(event) => updateExercise('answer', event.target.value)}/></label>{edit.options && <label className="form-label">{t('선택지')}<input value={edit.options.join(', ')} onChange={(event) => setEdit({ ...edit, options: event.target.value.split(',').map((item) => item.trim()) })}/></label>}<label className="form-label">{t('설명')}<textarea rows={2} value={visibleExplanation} onChange={(event) => updateExplanation(event.target.value)}/></label><PageNumberInput label={t('근거 쪽')} value={edit.page} onCommit={(next) => updateExercise('page', String(next))}/><button type="button" className="btn-solid" onClick={() => { setExercises((items) => items.map((item) => item.id === edit.id ? edit : item)); setEdit(null); onToast(t('연습 내용을 저장했어요.')); }}>{t('저장')}</button></section></div>}
    {confirmRegenerate && <div className="modal-backdrop" onClick={() => setConfirmRegenerate(false)}><section className="simple-modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}><h2>{language === 'en' ? 'Regenerate with AI' : 'AI로 연습 다시 만들기'}</h2><p>{language === 'en' ? `Replace the existing ${exercises.length} exercises with new ones?` : `기존 연습 ${exercises.length}개를 새로 만든 연습으로 바꿀까요?`}</p><div className="prof-actions"><button type="button" className="btn-ghost" onClick={() => setConfirmRegenerate(false)}>{language === 'en' ? 'Cancel' : '취소'}</button><button type="button" className="btn-solid" onClick={() => void generate()}>{language === 'en' ? 'Replace' : '바꾸기'}</button></div></section></div>}
    {showPublish && <div className="modal-backdrop" onClick={() => setShowPublish(false)}><form className="simple-modal" onSubmit={(event) => void publish(event)} role="dialog" aria-modal="true" aria-label={t('학습 범위 게시 확인')} onClick={(event) => event.stopPropagation()}><button type="button" className="modal-close" onClick={() => setShowPublish(false)}>×</button><span className="eyebrow">PUBLISH SCOPE</span><h2>{t('학습 범위를 확정할까요?')}</h2><p>{week}주차 · {subject} · PDF {from}–{to}쪽</p><div className="publish-summary"><b>{chosen.join(' · ') || topic}</b><small>연습 {exercises.length}개 · {filters.section}분반 학생 {studentCount ?? '—'}명</small></div><p>{isPublishedScope ? currentScopeStatus === 'SCHEDULED' ? t('저장하면 공개일에 수정된 내용으로 열려요.') : t('이미 공개된 범위예요. 저장하면 학생 화면에 바로 반영돼요.') : isFutureWeek ? language === 'en' ? `Students will see this scope on ${openDate(selectedWeekData?.startDate)}. Until then it appears locked to students.` : `${openDate(selectedWeekData?.startDate)} 주차 시작일에 학생들에게 공개됩니다. 그 전까지 학생 화면에는 잠금으로 보여요.` : language === 'en' ? 'Students can see this scope right away.' : '확정하면 학생들에게 바로 공개됩니다.'}</p><div className="prof-actions"><button type="button" className="btn-ghost" onClick={() => setShowPublish(false)}>{t('계속 수정')}</button><button type="submit" className="btn-solid" disabled={busy || !selectedWeekData}>{busy ? t('게시하는 중…') : isPublishedScope ? t('수정 내용 반영') : isFutureWeek ? t('게시 예약') : t('지금 게시')}</button></div></form></div>}
  </div>;
}
