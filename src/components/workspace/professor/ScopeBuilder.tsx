import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { getExerciseTypes, getProfessorCourses } from '../../../api/profCourses';
import { getMaterials, uploadMaterial } from '../../../api/materials';
import { addDays, createScope, generateExercises as requestExercises, getScope, getScopes, pageRangeIssue, publishScope, regenerateExerciseItem, scopePeriodError, updateExerciseItem, updateScope } from '../../../api/scopes';
import { ApiError, USE_MOCK, isMockActive, isMockFallback, isServerUnavailable, setMockFallback } from '../../../api/client';
import type { ExerciseType, Material, ProfCourses, ScopeList, ScopeStatus } from '../../../api/types';
import { useApi, ApiEmptyState, ApiErrorState, ApiLoadingState } from '../../../api/useApi';
import { useProfFilters } from './ProfFilterContext';
import { useProfessorLanguage } from './ProfessorLanguageContext';
import { ScopeListCard } from './ScopeLibrary';
import { DEMO_REFERENCE_DATE } from '../../../api/mockDate';
import { getScopeStatusLabel } from '../../../lib/statusLabels';
import { ALTERNATE_EXERCISES } from '../../../config/scopeEditMocks';
import { MockDataNotice } from '../../common/MockDataNotice';
import { exerciseFromQuestion, exerciseToDraftItem, questionsForApi, type Exercise } from './scopeExercise';
import { ScopeQuestionPreview } from './ScopeQuestionPreview';
import { ScopeExerciseEditor } from './ScopeExerciseEditor';
import { MaterialPicker } from './MaterialPicker';
type Props = { onNavigate: (path: string) => void; onToast: (message: string) => void; editScopeId?: number; externalError?: Error | null; onRetryExternal?: () => void };
type Subject = '포르투갈어 문법' | '포르투갈어 읽기와 쓰기' | '포르투갈어 회화';
const subjectForCourse: Record<'grammar' | 'writing' | 'speaking', Subject> = { grammar: '포르투갈어 문법', writing: '포르투갈어 읽기와 쓰기', speaking: '포르투갈어 회화' };
const courseIdForSubject: Record<Subject, number> = { '포르투갈어 문법': 1, '포르투갈어 읽기와 쓰기': 2, '포르투갈어 회화': 3 };
const exerciseTypeForSubject: Record<Subject, ExerciseType> = { '포르투갈어 문법': 'GRAMMAR', '포르투갈어 읽기와 쓰기': 'READING_WRITING', '포르투갈어 회화': 'SPEAKING' };
const courseForSubject: Record<Subject, 'grammar' | 'writing' | 'speaking'> = { '포르투갈어 문법': 'grammar', '포르투갈어 읽기와 쓰기': 'writing', '포르투갈어 회화': 'speaking' };
/** 출제 영역 → 그 영역을 주로 쓰는 과목. 저장된 주차를 열 때 화면 과목을 맞추는 데 씁니다. */
const subjectForExerciseType: Record<ExerciseType, Subject> = { GRAMMAR: '포르투갈어 문법', READING_WRITING: '포르투갈어 읽기와 쓰기', SPEAKING: '포르투갈어 회화' };
/** 서버는 제목을 100자까지 받습니다(넘으면 400 INVALID_INPUT). */
const SCOPE_TITLE_MAX = 100;
/** 오늘 날짜 "YYYY-MM-DD"(브라우저 현지 시각). */
const localToday = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; };
/** 쪽 번호 입력. type="number"는 React가 "01" 같은 앞자리 0을 지우지 못해서(값이 같다고 봄) 직접 숫자만 받습니다. */
function PageNumberInput({ label, value, onCommit, disabled }: { label: string; value: number; onCommit: (next: number) => void; disabled?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <label className="form-label">{label}<input type="text" inputMode="numeric" pattern="[0-9]*" value={draft ?? String(value)} disabled={disabled}
    onChange={(event) => { const digits = event.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 5); setDraft(digits); if (digits) onCommit(Number(digits)); }}
    onBlur={() => setDraft(null)}/></label>;
}
export function ScopeBuilder({ onNavigate, onToast, editScopeId, externalError, onRetryExternal }: Props) {
  const { filters, setFilters } = useProfFilters(); const { t, language, serverTextVersion } = useProfessorLanguage();
  const defaultSubject: Subject = subjectForCourse[filters.course] ?? '포르투갈어 문법';
  const [subject, setSubject] = useState<Subject>(defaultSubject);
  const courseId = courseIdForSubject[subject]; const sectionId = Number(filters.section);
  // 출제 영역은 주차마다 저장되는 값이에요. 과목에서 파생하면 주차를 열 때마다 서버 값을 덮어써서(PUT은 전체 교체) 따로 들고 있습니다.
  const [exerciseType, setExerciseType] = useState<ExerciseType>(exerciseTypeForSubject[defaultSubject]);
  const professorCoursesApi = useApi<ProfCourses>(() => getProfessorCourses(), [serverTextVersion]);
  const materialsApi = useApi(() => getMaterials(), []);
  const typesApi = useApi(() => getExerciseTypes(courseId), [courseId, serverTextVersion]);
  const scopeApi = useApi(() => editScopeId ? getScope(editScopeId) : Promise.resolve(null), [editScopeId]);
  const [scopeListRetry, setScopeListRetry] = useState(0); const [scopeListError, setScopeListError] = useState<Error | null>(null); const [scopeListData, setScopeListData] = useState<ScopeList | null>(null);
  const handleScopeListError = useCallback((error: Error | null) => setScopeListError(error), []);
  const handleScopeListData = useCallback((data: ScopeList | null) => setScopeListData(data), []);
  const apiError = externalError ?? professorCoursesApi.error ?? materialsApi.error ?? typesApi.error ?? scopeApi.error ?? scopeListError;
  // 실서버 연결 실패로 목 데이터를 대신 보여 주는 중인지(목 모드는 USE_MOCK)
  const [fallback, setFallback] = useState(() => isMockFallback());
  const showingMock = USE_MOCK || fallback;
  // 다시 불러오기(목 대체 ↔ 실서버 전환) 때 주차 내용을 새로 채우도록 바뀌는 값
  const [dataEpoch, setDataEpoch] = useState(0);
  const retryAllData = () => { onRetryExternal?.(); professorCoursesApi.retry(); materialsApi.retry(); typesApi.retry(); scopeApi.retry(); setScopeListError(null); setScopeListRetry((value) => value + 1); setDataEpoch((value) => value + 1); };
  // 실서버 모드에서 서버에 닿지 못하면(응답 없음·5xx) 목 데이터로 대신 보여 주고 안내를 띄웁니다. 401/403/404/409는 지금처럼 오류로 보여요.
  useEffect(() => {
    if (USE_MOCK || fallback || !apiError || !isServerUnavailable(apiError)) return;
    setMockFallback(true); setFallback(true); retryAllData();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiError, fallback]);
  // 이 화면을 떠나면 목 대체를 끕니다(다른 화면은 계속 실서버를 써요).
  useEffect(() => () => setMockFallback(false), []);
  const reconnect = () => { setMockFallback(false); setFallback(false); retryAllData(); };
  // 방금 올린 자료는 목록 재조회가 끝나기 전에도 바로 쓸 수 있게 직접 합칩니다(그 사이에 예전 자료로 되돌아가지 않도록).
  const [uploadedMaterial, setUploadedMaterial] = useState<Material | null>(null);
  const serverMaterials = materialsApi.data?.materials ?? [];
  const materials = uploadedMaterial && !serverMaterials.some((material) => material.materialId === uploadedMaterial.materialId) ? [uploadedMaterial, ...serverMaterials] : serverMaterials;
  const [materialId, setMaterialId] = useState(0); const selectedMaterial = materials.find((material) => material.materialId === materialId) ?? null;
  const recentMaterialId = materials[0]?.materialId ?? 0;
  // 교수가 직접 고르거나 올린 자료는 주차 불러오기가 덮어쓰지 않게 기억합니다.
  const pickedMaterial = useRef(false);
  // 새 주차는 비어 있는 상태로 시작합니다(교재·쪽·제목은 교수가 정하는 값이라 임의 기본값을 넣지 않아요).
  const [week, setWeek] = useState(filters.week); const [from, setFrom] = useState(1); const [to, setTo] = useState(1);
  const [topic, setTopic] = useState('');
  const [exercises, setExercises] = useState<Exercise[]>([]);
  /** AI가 돌려준 출제 근거 요약(summary_ko). 주차 제목과는 다른 값이라 따로 보여 줍니다. */
  const [aiSummary, setAiSummary] = useState('');
  const [scopeId, setScopeId] = useState<number | null>(editScopeId ?? null); const [scopeStatus, setScopeStatus] = useState<ScopeStatus | null>(null); const [busy, setBusy] = useState(false); const [uploadBusy, setUploadBusy] = useState(false);
  const [showPublish, setShowPublish] = useState(false); const [drag, setDrag] = useState(false);
  // 문제 미리보기에서 보고 있는 문항, 수정 팝업을 연 문항(번호)
  const [previewIndex, setPreviewIndex] = useState(0); const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);

  const hydratedWeek = useRef<string | null>(null);
  const [periodStart, setPeriodStart] = useState(''); const [periodEnd, setPeriodEnd] = useState('');
  const [savedPeriod, setSavedPeriod] = useState({ start: '', end: '' }); const [periodBusy, setPeriodBusy] = useState(false);
  // 교수가 기간을 직접 바꿨는지. 새 범위를 만들 때 바꾸지 않았으면 날짜를 보내지 않아 서버가 자동으로 정하게 둡니다.
  const periodTouched = useRef(false);
  const applyPeriod = useCallback((start?: string | null, end?: string | null) => { const next = { start: start ?? '', end: end ?? '' }; periodTouched.current = false; setPeriodStart(next.start); setPeriodEnd(next.end); setSavedPeriod(next); }, []);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const pageCount = selectedMaterial?.pageCount ?? 0;
  // 서버와 같은 규칙(1쪽부터, 시작 ≤ 끝, 자료 쪽수 이내)으로 먼저 걸러 줍니다.
  const rangeIssue = pageRangeIssue(from, to, pageCount);
  const rangeError = !rangeIssue ? ''
    : rangeIssue === 'BELOW_MIN' ? t('쪽 번호는 1쪽부터 선택할 수 있어요.')
    : rangeIssue === 'REVERSED' ? t('시작 쪽은 끝 쪽보다 클 수 없어요.')
    : language === 'en' ? `Choose a page between 1 and ${pageCount} in the PDF.` : `PDF의 1–${pageCount}쪽 범위에서 선택해 주세요.`;
  const selectedCourseData = professorCoursesApi.data?.courses.find((course) => course.courseId === courseId);
  // 과목명은 GET /prof/courses가 준 제목을 씁니다. 아직 못 받았을 때만 화면 기본값으로 버팁니다.
  const courseTitle = t(selectedCourseData?.title ?? '') || t(subject);
  const selectedWeekData = selectedCourseData?.weeks.find((item) => item.week === week);
  const currentWeekScope = scopeListData?.scopes.find((item) => item.week === week);
  const currentScopeStatus = currentWeekScope?.status ?? scopeStatus;
  const isPublishedScope = currentScopeStatus === 'IN_PROGRESS' || currentScopeStatus === 'SCHEDULED';
  const openDate = (value?: string) => value ? `${value.slice(5, 7)}.${value.slice(8, 10)}` : '';
  // 게시 기간(직접 설정). 목은 데모 기준일, 실서버는 오늘 날짜로 공개 여부를 판단합니다.
  const referenceDate = isMockActive() ? DEMO_REFERENCE_DATE : localToday();
  const periodStartValue = periodStart || selectedWeekData?.startDate || '';
  const periodEndValue = periodEnd || selectedWeekData?.endDate || '';
  const periodError = scopePeriodError(periodStart || null, periodEnd || null);
  // 게시된 범위(예약·진행 중·종료)는 기간만 바꿀 수 있어요. 서버가 나머지 입력은 무시하므로 화면에서도 막습니다.
  const periodOnly = currentScopeStatus === 'SCHEDULED' || currentScopeStatus === 'IN_PROGRESS' || currentScopeStatus === 'DONE';
  const periodDirty = periodStart !== savedPeriod.start || periodEnd !== savedPeriod.end;
  const isFutureWeek = Boolean(periodStartValue && periodStartValue > referenceDate);
  const studentCount = scopeListData?.studentCount;
  // 종료된 주차에는 게시가 안 됩니다(서버가 409 SCOPE_NOT_PUBLISHABLE). 버튼을 아예 숨겨요.
  const weekEnded = currentScopeStatus === 'DONE' || Boolean(periodEndValue && periodEndValue < referenceDate);
  // 출제는 DRAFT 주차에만 되고, 자료·쪽 범위·출제 영역이 모두 있어야 합니다(없으면 서버가 400).
  const generateBlocked = !selectedMaterial ? t('강의자료와 쪽 범위를 먼저 설정해 주세요.')
    : rangeError ? rangeError
    : !topic.trim() ? t('주차 제목을 입력해 주세요.')
    : isPublishedScope ? t('이미 게시한 주차에는 다시 출제할 수 없어요.')
    : weekEnded ? t('이미 종료된 주차예요.')
    : '';
  useEffect(() => { const next = subjectForCourse[filters.course]; if (next !== subject) setSubject(next); }, [filters.course, subject]);
  useEffect(() => { const refresh = () => professorCoursesApi.retry(); window.addEventListener('hufs-demo-change', refresh); return () => window.removeEventListener('hufs-demo-change', refresh); }, [professorCoursesApi.retry]);
  useEffect(() => { if (filters.week !== week) setWeek(filters.week); }, [filters.week, week]);
  useEffect(() => {
    if (editScopeId) return;
    const key = `${courseId}:${sectionId}:${week}:${dataEpoch}`;
    if (hydratedWeek.current === key) return;
    hydratedWeek.current = key;
    let cancelled = false;
    void getScopes(courseId, sectionId).then(async (list) => {
      if (cancelled) return;
      setScopeListData(list);
      const existing = list.scopes.find((item) => item.week === week);
      if (!existing) {
        setScopeId(null); setScopeStatus(null); setFrom(1); setTo(1); applyPeriod(null, null);
        setTopic(''); setAiSummary(''); setExerciseType(exerciseTypeForSubject[subject]); setExercises([]); setPreviewIndex(0);
        return;
      }
      const detail = await getScope(existing.scopeId);
      if (cancelled || !detail) return;
      setScopeId(detail.scopeId); setScopeStatus(detail.status); setFrom(detail.startPage); setTo(detail.endPage); applyPeriod(detail.startDate ?? existing.startDate, detail.endDate ?? existing.endDate);
      setTopic(detail.title); setAiSummary(''); setExercises(detail.questions.map(exerciseFromQuestion));
      // 주차에 저장된 출제 영역을 그대로 씁니다. 과목에서 다시 계산하면 저장된 값을 덮어써요.
      setExerciseType(detail.exerciseType);
      // 저장된 자료가 있을 때만 되돌립니다. 0(서버가 아직 자료를 모르는 자리)이거나 교수가 방금 고른 자료가 있으면 그대로 둬요.
      if (detail.materialId > 0 && !pickedMaterial.current) setMaterialId(detail.materialId);
      setPreviewIndex(0);
    }).catch((reason: unknown) => { if (!cancelled) onToast(reason instanceof Error ? reason.message : '학습 범위를 불러오지 못했어요.'); });
    return () => { cancelled = true; };
  }, [courseId, sectionId, week, editScopeId, dataEpoch]);
  useEffect(() => { if (!scopeApi.data || !editScopeId) return; const scope = scopeApi.data; setScopeId(scope.scopeId); setScopeStatus(scope.status); applyPeriod(scope.startDate, scope.endDate); setSubject(scope.courseId === 2 ? '포르투갈어 읽기와 쓰기' : scope.courseId === 3 ? '포르투갈어 회화' : '포르투갈어 문법'); setWeek(scope.week); setFrom(scope.startPage); setTo(scope.endPage); setTopic(scope.title); setAiSummary(''); setExerciseType(scope.exerciseType); if (scope.materialId > 0 && !pickedMaterial.current) setMaterialId(scope.materialId); setExercises(scope.questions.map(exerciseFromQuestion)); setPreviewIndex(0); }, [scopeApi.data, editScopeId]);
  // 새 범위는 주차 일정으로 기간 칸을 채워 둡니다(교수가 직접 바꾸기 전까지).
  useEffect(() => {
    if (currentWeekScope || editScopeId || periodTouched.current || !selectedWeekData?.startDate) return;
    setPeriodStart(selectedWeekData.startDate); setPeriodEnd(selectedWeekData.endDate ?? ''); setSavedPeriod({ start: selectedWeekData.startDate, end: selectedWeekData.endDate ?? '' });
  }, [currentWeekScope, editScopeId, selectedWeekData?.startDate, selectedWeekData?.endDate, week]);
  // 고른 자료가 목록에 없을 때만(처음 들어왔을 때 등) 최근 사용 자료로 맞춥니다. 고른 자료가 있으면 건드리지 않아요.
  useEffect(() => { if (selectedMaterial || !recentMaterialId) return; setMaterialId(recentMaterialId); }, [selectedMaterial?.materialId, recentMaterialId]);
  useEffect(() => {
    if (!scopeId || !exercises.length || editScopeId || periodOnly || periodError || scopeStatus === 'IN_PROGRESS' || scopeStatus === 'SCHEDULED' || currentWeekScope?.status === 'IN_PROGRESS' || currentWeekScope?.status === 'SCHEDULED') return;
    const timer = window.setTimeout(() => {
      void updateScope(scopeId, { scopeId, courseId, sectionId, week, materialId, startPage: from, endPage: to, title: topic, exerciseType, questions: questionsForApi(exercises), updatedAt: new Date().toISOString(), ...periodForSave() }).catch((reason: unknown) => onToast(reason instanceof Error ? reason.message : '임시 저장하지 못했어요.'));
    }, 500);
    return () => window.clearTimeout(timer);
  }, [scopeId, scopeStatus, currentWeekScope?.status, exercises, courseId, sectionId, week, materialId, from, to, topic, exerciseType, editScopeId, periodOnly, periodError, periodStart, periodEnd]);
  /** 이미 있는 범위에 보낼 기간. 비어 있으면 키를 빼서 서버가 기존 기간을 유지합니다. */
  function periodForSave() { return { ...(periodStart ? { startDate: periodStart } : {}), ...(periodEnd ? { endDate: periodEnd } : {}) }; }
  /** 새로 만드는 범위에 보낼 기간. 교수가 바꾸지 않았으면 보내지 않아 서버가 자동 계산합니다. */
  function periodForCreate() { return periodTouched.current ? periodForSave() : {}; }
  function changePeriodStart(value: string) {
    periodTouched.current = true; setPeriodStart(value);
    // 시작일을 바꿨을 때 종료일이 비었거나 더 빠르면 서버 규칙처럼 시작일 + 6일로 맞춰 둡니다.
    if (value && (!periodEnd || periodEnd < value)) setPeriodEnd(addDays(value, 6));
  }
  function changePeriodEnd(value: string) { periodTouched.current = true; setPeriodEnd(value); }
  /** 게시된 범위(예약·진행 중·종료)는 기간만 따로 저장합니다. */
  async function savePeriod() {
    if (!scopeId || periodBusy || periodError) return;
    setPeriodBusy(true);
    try {
      await updateScope(scopeId, periodForSave());
      setSavedPeriod({ start: periodStart, end: periodEnd }); periodTouched.current = false;
      // 상태(예약·진행 중·종료)는 날짜로 다시 계산되므로 목록과 주차 정보를 새로 불러옵니다.
      const latest = await getScopes(courseId, sectionId);
      setScopeListData(latest); const row = latest.scopes.find((item) => item.week === week); if (row) setScopeStatus(row.status);
      setScopeListRetry((value) => value + 1); professorCoursesApi.retry();
      onToast(t('게시 기간을 저장했어요.'));
    } catch (error) { onToast(t(error instanceof Error ? error.message : '게시 기간을 저장하지 못했어요.')); }
    finally { setPeriodBusy(false); }
  }
  /** 출제 영역을 바꾸면 그 영역을 쓰는 과목으로 화면도 맞춥니다(기존 동작 유지). */
  function selectExerciseType(next: ExerciseType) {
    setExerciseType(next);
    const nextSubject = subjectForExerciseType[next];
    setSubject(nextSubject);
    setFilters((current) => ({ ...current, course: courseForSubject[nextSubject] }));
  }
  async function upload(file?: File) {
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) { onToast(t('PDF 파일만 선택할 수 있어요.')); return; }
    setUploadBusy(true);
    try { const material = await uploadMaterial(file); pickedMaterial.current = true; setUploadedMaterial(material); setMaterialId(material.materialId); materialsApi.retry(); onToast(t('강의자료를 올렸어요.')); }
    catch (error) { const reason = error instanceof Error ? error : new Error('강의자료를 올리지 못했어요.'); onToast(reason.message); }
    finally { setUploadBusy(false); }
  }
  async function generate() {
    if (busy) return; // 출제는 최대 2분이 걸려서, 중복 요청이 기존 초안을 덮어쓰지 않게 막습니다.
    if (currentWeekScope && exercises.length > 0 && !confirmRegenerate) { setConfirmRegenerate(true); return; }
    setConfirmRegenerate(false);
    if (generateBlocked) { onToast(generateBlocked); return; }
    setBusy(true);
    try {
      const generated = await requestExercises({ courseId, materialId, startPage: from, endPage: to, exerciseType, count: 5, sectionId, week, title: topic });
      const nextExercises = generated.questions.map((question, index) => exerciseFromQuestion({ ...question, questionId: index + 1, sourcePage: question.sourcePage ?? from }, index));
      const latestScopes = await getScopes(courseId, sectionId);
      setScopeListData(latestScopes);
      const existing = latestScopes.scopes.find((scope) => scope.week === week);
      if (existing) {
        setScopeId(existing.scopeId); setScopeStatus(existing.status);
      } else {
        try {
          const created = await createScope({ courseId, sectionId, week, materialId, startPage: from, endPage: to, exerciseType, title: topic, questions: questionsForApi(nextExercises), ...periodForCreate() });
          setScopeId(created.scopeId); setScopeStatus(created.status);
        } catch (error) {
          if (!(error instanceof ApiError) || error.code !== 409) throw error;
          const refreshedScopes = await getScopes(courseId, sectionId);
          const racedScope = refreshedScopes.scopes.find((scope) => scope.week === week);
          if (!racedScope) throw error;
          setScopeListData(refreshedScopes); setScopeId(racedScope.scopeId); setScopeStatus(racedScope.status);
        }
      }
      // summary_ko는 "…확인하는 5문항입니다" 같은 출제 근거 설명이라 주차 제목으로 쓰지 않고 따로 보여 줍니다.
      setExercises(nextExercises); setAiSummary(generated.summary ?? ''); setPreviewIndex(0);
      onToast(t('AI가 연습 예시를 만들었어요.'));
    } catch (error) {
      const reason = error instanceof Error ? error : new Error('연습 문제를 만들지 못했어요.');
      // 서버 message를 그대로 보여 줍니다. 입력 카드는 항상 보여서 자료·쪽 범위를 바로 고칠 수 있어요.
      onToast(t(reason.message));
    }
    finally { setBusy(false); }
  }
  async function publish(event: FormEvent) {
    event.preventDefault(); if (rangeError || periodError || !exercises.length || !topic.trim()) return;
    if (fallback) { setShowPublish(false); onToast(t('목업 데이터라서 게시되지 않았어요.')); return; }
    setBusy(true);
    try {
      const latestScopes = await getScopes(courseId, sectionId);
      setScopeListData(latestScopes);
      let existing = latestScopes.scopes.find((scope) => scope.week === week);
      let currentScopeId = existing?.scopeId ?? null;
      let savedStatus: ScopeStatus | null = existing?.status ?? null;
      if (!currentScopeId) {
        const created = await createScope({ courseId, sectionId, week, materialId, startPage: from, endPage: to, exerciseType, title: topic, questions: questionsForApi(exercises), ...periodForCreate() });
        currentScopeId = created.scopeId; savedStatus = created.status; setScopeId(currentScopeId); setScopeStatus(created.status);
      } else {
        setScopeId(currentScopeId); setScopeStatus(savedStatus);
      }
      await updateScope(currentScopeId, { scopeId: currentScopeId, courseId, sectionId, week, materialId, startPage: from, endPage: to, title: topic, exerciseType, questions: questionsForApi(exercises), updatedAt: new Date().toISOString(), ...periodForSave() });
      if (savedStatus === 'IN_PROGRESS' || savedStatus === 'SCHEDULED') {
        setShowPublish(false);
        onToast(t('수정 내용을 반영했어요.'));
        return;
      }
      const result = await publishScope(currentScopeId);
      const opensOn = openDate(result.opensAt ?? periodStartValue);
      setShowPublish(false);
      onToast(result.status === 'IN_PROGRESS' ? t('학습 범위를 게시했어요.') : language === 'en' ? `Scheduled to be published on ${opensOn}.` : `${opensOn}에 공개되도록 예약했어요.`);
      onNavigate('/prof/scope/new');
    } catch (error) { const reason = error instanceof Error ? error : new Error('학습 범위를 게시하지 못했어요.'); onToast(t(reason.message)); }
    finally { setBusy(false); }
  }
  /** 문항 삭제(확인 후). 미리보기 위치도 맞춰요. */
  function deleteExercise(index: number) {
    const target = exercises[index];
    if (!target || !window.confirm(language === 'en' ? `Delete question ${index + 1}?` : `문항 ${index + 1}을 삭제할까요?`)) return;
    setExercises((items) => items.filter((item) => item.id !== target.id));
    setPreviewIndex((value) => Math.max(0, Math.min(value, exercises.length - 2)));
  }
  /** 서버 AI 출제 문항인지(목·대체 데이터 문항은 화면에서만 바꾸고 자동 저장으로 남겨요). */
  const usesItemApi = (exercise: Exercise) => Boolean(exercise.draft && scopeId && !showingMock);
  /** 문항 API 응답(세트 전체)으로 화면 문항을 바꿉니다. 근거 쪽(page)은 화면 값을 그대로 둬요. */
  function applyServerSet(questions: Parameters<typeof exerciseFromQuestion>[0][]) {
    setExercises((items) => questions.map((question, index) => { const next = exerciseFromQuestion(question, index); const before = items.find((item) => item.draft?.itemId === next.draft?.itemId) ?? items[index]; return before ? { ...next, page: before.page } : next; }));
    return questions.map(exerciseFromQuestion);
  }
  /** 문항 수정·다시 만들기 에러를 화면 문구로 바꿉니다. 출제 규칙 위반(422)은 서버 이유를 그대로 보여 줘요. */
  function itemErrorMessage(error: unknown, fallback: string) {
    if (!(error instanceof ApiError)) return t(fallback);
    if (error.code === 409) return t('게시한 세트는 수정할 수 없어요.');
    if (error.code === 404) return t('문항을 찾을 수 없어요. 새로고침한 뒤 다시 시도해 주세요.');
    if (error.code === 503) return t('AI가 문항을 다시 만들지 못했어요. 잠시 후 다시 시도해 주세요.');
    if (error.code === 400 && error.errorCode === 'INVALID_INPUT') return error.message || t('문항 유형은 바꿀 수 없어요.');
    return error.message ? t(error.message) : t(fallback);
  }
  async function saveExercise(index: number, next: Exercise) {
    if (usesItemApi(next)) {
      const item = exerciseToDraftItem(next)!;
      try {
        const saved = await updateExerciseItem(scopeId!, item);
        if (saved.length) applyServerSet(saved); else setExercises((items) => items.map((current, itemIndex) => itemIndex === index ? next : current));
      } catch (error) {
        // 게시된 세트(409)면 상태를 다시 불러와 수정 버튼을 숨깁니다.
        if (error instanceof ApiError && error.code === 409) { setScopeListRetry((value) => value + 1); professorCoursesApi.retry(); }
        throw new Error(itemErrorMessage(error, '문항을 저장하지 못했어요.'));
      }
    } else {
      setExercises((items) => items.map((item, itemIndex) => itemIndex === index ? next : item));
    }
    closeEditor();
    onToast(language === 'en' ? `Question ${index + 1} saved.` : `문항 ${index + 1}을 저장했어요.`);
  }
  function closeEditor() { setEditingIndex(null); window.setTimeout(() => editButtonRef.current?.focus(), 0); }
  /**
   * "이 문항만 AI로 다시 만들기": 서버 문항은 POST .../items/{itemId}/regenerate(수십 초, 서버가 바로 저장)로,
   * 목 문항은 같은 유형의 다른 예시로 바꿔요.
   */
  async function regenerateOne(current: Exercise): Promise<Exercise | null> {
    if (usesItemApi(current)) {
      const itemId = current.draft!.itemId;
      try {
        const fresh = applyServerSet(await regenerateExerciseItem(scopeId!, itemId));
        const replaced = fresh.find((item) => item.draft?.itemId === itemId) ?? null;
        onToast(t('AI가 이 문항을 다시 만들었어요.'));
        return replaced ? { ...replaced, page: current.page } : null;
      } catch (error) { throw new Error(itemErrorMessage(error, 'AI가 문항을 다시 만들지 못했어요. 잠시 후 다시 시도해 주세요.')); }
    }
    if (!showingMock) { onToast(t('이 문항만 다시 만드는 기능은 준비 중이에요.')); return null; }
    const pool = current.type ? ALTERNATE_EXERCISES[current.type] ?? [] : [];
    const seed = pool.find((item) => item.sentence !== current.prompt) ?? pool[0];
    if (!seed) { onToast(t('이 문항만 다시 만드는 기능은 준비 중이에요.')); return null; }
    onToast(t('AI가 이 문항을 다시 만들었어요.'));
    return { ...exerciseFromQuestion({ ...seed, questionId: Number(current.id) || 1 }, 0), id: current.id, page: seed.sourcePage ?? current.page };
  }
  // 게시 기간 입력(POST·PUT의 startDate·endDate). 설정 단계와 미리보기 단계 모두에서 보여 줍니다.
  const periodFields = <div className="scope-period" role="group" aria-label={t('게시 기간')}>
    <span className="form-label scope-period__label">{t('게시 기간')}</span>
    <div className="page-range-fields"><label className="form-label">{t('시작일')}<input type="date" value={periodStart} max={periodEnd || undefined} disabled={periodBusy} onChange={(event) => changePeriodStart(event.target.value)}/></label><span>—</span><label className="form-label">{t('종료일')}<input type="date" value={periodEnd} min={periodStart || undefined} disabled={periodBusy} onChange={(event) => changePeriodEnd(event.target.value)}/></label></div>
    {periodError ? <p className="form-error">{t(periodError)}</p> : <small className="scope-period__note">{t(periodOnly ? '게시된 범위는 기간만 바꿀 수 있어요. 시작일을 오늘로 앞당기면 바로 학생에게 열려요.' : '주차 일정에 맞춰 채워 두었어요. 필요하면 직접 바꿀 수 있어요.')}</small>}
    {periodOnly && scopeId && <button type="button" className="btn-ghost scope-period__save" disabled={periodBusy || !!periodError || !periodDirty} onClick={() => void savePeriod()}>{periodBusy ? t('저장하는 중…') : t('기간 저장')}</button>}
  </div>;
  return <div className="prof-page scope-builder">
    {showingMock && <MockDataNotice variant="page" reason={fallback ? 'fallback' : 'mock'} onRetry={reconnect} t={t}/>}
    {apiError && !(fallback && isServerUnavailable(apiError)) && <ApiErrorState error={apiError} onRetry={retryAllData}/>}
    {!apiError && (professorCoursesApi.loading || materialsApi.loading || typesApi.loading || (editScopeId && scopeApi.loading)) && <ApiLoadingState label={t('학습 범위를 불러오는 중…')}/>}
    <header className="prof-page-head"><div><span className="eyebrow">SCOPE STUDIO · P2</span><h1>{t('학습 범위 설정')}</h1><p>{language === 'en' ? `Set the scope and exercises for ${courseTitle}, Section ${filters.section}. Preview the student view.` : `${courseTitle} · ${filters.section}분반 범위와 연습을 설정하고 학생 화면을 미리 봅니다.`}</p></div>{selectedWeekData && <span className="tag">{getScopeStatusLabel(selectedWeekData.status, language)}</span>}</header>
    <div className="scope-layout"><section className="scope-form-col">
        <div className="prof-card scope-step"><div className="scope-step__title"><i>1</i><div><b>{t('강의자료')}</b><small>{t('PDF 파일과 페이지를 선택해요.')}</small></div></div>
          {materialsApi.loading ? <ApiLoadingState label={t('강의자료를 불러오는 중…')}/> : materialsApi.error ? null : materials.length ? <MaterialPicker materials={materials} selected={selectedMaterial} disabled={periodOnly} onPick={(id) => { if (id === selectedMaterial?.materialId) return; pickedMaterial.current = true; setMaterialId(id); onToast(t('강의자료를 바꿨어요.')); }}/> : <ApiEmptyState message={t('등록된 강의자료가 없어요. PDF를 올려 주세요.')}/ >}
          <label className={`pdf-drop ${drag ? 'is-drag' : ''}`} onDragOver={(event) => { event.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(event) => { event.preventDefault(); setDrag(false); void upload(event.dataTransfer.files[0]); }}>{uploadBusy ? t('강의자료를 올리는 중…') : <>{t('PDF를 여기에 놓거나')} <b>{t('새 PDF 올리기')}</b></>}<input type="file" accept="application/pdf" disabled={periodOnly} onChange={(event) => void upload(event.target.files?.[0])}/></label>
          {/* 스캔(이미지) PDF는 업로드는 되지만 출제 단계에서 막힙니다. */}
          <small className="pdf-drop-note">{t('글자를 선택할 수 있는 PDF여야 출제됩니다. 파일은 20MB까지 올릴 수 있어요.')}</small>
        </div>
        <div className="prof-card scope-step"><div className="scope-step__title"><i>2</i><div><b>{t('주차·쪽 범위')}</b><small>{!selectedMaterial ? t('먼저 강의자료를 골라 주세요.') : pageCount > 0 ? (language === 'en' ? `Choose any range within the PDF's ${pageCount} pages.` : `PDF ${pageCount}쪽 안에서 원하는 범위를 정해요.`) : t('원하는 쪽 범위를 정해요.')}</small></div></div>
          <label className="form-label">{t('주차')}<select value={week} onChange={(event) => { const value = Number(event.target.value); setWeek(value); setFilters((current) => ({ ...current, week: value })); }}>{(selectedCourseData?.weeks ?? []).map((item) => <option key={item.week} value={item.week}>{language === 'en' ? `Week ${item.week} · ${getScopeStatusLabel(item.status, language)}` : `${item.week}주차 · ${getScopeStatusLabel(item.status, language)}`}</option>)}</select></label>
          {/* 자료를 고르지 않으면 쪽 범위를 정할 수 없어요(어떤 PDF의 몇 쪽인지 알 수 없어서요). */}
          {periodFields}
          <div className="page-range-fields"><PageNumberInput label={t('시작 쪽')} value={from} onCommit={setFrom} disabled={!selectedMaterial || periodOnly}/><span>—</span><PageNumberInput label={t('끝 쪽')} value={to} onCommit={setTo} disabled={!selectedMaterial || periodOnly}/></div>{rangeError && <p className="form-error">{rangeError}</p>}
          {/* 주차 제목은 교수가 정합니다. AI 출제의 label로도 쓰여요(80자까지 보냅니다). */}
          <label className="form-label">{t('주차 제목')}<input value={topic} maxLength={SCOPE_TITLE_MAX} placeholder={t('예: 부정관사와 성·수 일치')} disabled={periodOnly} onChange={(event) => setTopic(event.target.value)}/></label>
          {/* 선택 가능한 출제 영역과 라벨은 GET /prof/exercise-types가 줍니다(추천 영역은 recommended). */}
          <div className="exercise-type-picker"><span className="form-label">{t('문제 유형 선택')}</span>{typesApi.loading ? <ApiLoadingState label={t('문제 유형을 불러오는 중…')}/> : typesApi.error ? null : typesApi.data?.types.length ? <><div className="exercise-type-picker__options" role="group" aria-label={t('문제 유형 선택')}>{typesApi.data.types.map((item) => <button key={item.type} type="button" className={exerciseType === item.type ? 'is-selected' : ''} aria-pressed={exerciseType === item.type} disabled={periodOnly} onClick={() => selectExerciseType(item.type)}>{t(item.label)}{item.recommended ? ' ✦' : ''}</button>)}</div><small>{t('선택한 유형에 맞춰 과목과 연습 문제를 설정합니다.')}</small></> : <ApiEmptyState message={t('선택할 수 있는 문제 유형이 없어요.')}/>}</div>
        </div><button type="button" className="btn-solid scope-generate" disabled={busy || !!apiError || !!generateBlocked || materialsApi.loading || typesApi.loading} onClick={() => { if (currentWeekScope && exercises.length) setConfirmRegenerate(true); else void generate(); }}>{busy ? t('AI가 연습을 만들고 있어요…') : t(currentWeekScope && exercises.length ? '✦ AI로 연습 다시 만들기' : '✦ AI로 연습 만들기')}</button>
        {busy ? <p className="autosave-note">{t('최대 2분까지 걸릴 수 있어요. 창을 닫지 말고 기다려 주세요.')}</p> : generateBlocked ? <p className="form-error">{generateBlocked}</p> : null}
      {scopeApi.loading && editScopeId && <ApiLoadingState label={t('학습 범위를 불러오는 중…')}/>}
    </section><section className="scope-student-col"><ScopeListCard key={`${courseId}-${sectionId}`} refreshToken={scopeListRetry} onErrorChange={handleScopeListError} onDataChange={handleScopeListData} onNavigate={onNavigate}/>
      {/* 출제 근거 요약은 서버가 준 summary_ko를 그대로 보여 줍니다. */}
      {aiSummary && exercises.length > 0 && <p className="preview-intro">{aiSummary}</p>}
      <ScopeQuestionPreview subject={subject} exercises={exercises} index={previewIndex} onIndexChange={setPreviewIndex} onEdit={() => setEditingIndex(Math.min(previewIndex, exercises.length - 1))} onDelete={() => deleteExercise(Math.min(previewIndex, exercises.length - 1))} canDelete={!exercises.some(usesItemApi)} locked={periodOnly} editButtonRef={editButtonRef} t={t} language={language}/>
      {exercises.length > 0 && <div className="scope-publish-row">{weekEnded
        ? <p className="form-error">{t('이미 종료된 주차라서 게시할 수 없어요.')}</p>
        : <button type="button" className="btn-solid publish-trigger" disabled={!!apiError || !!rangeError || !exercises.length || !topic.trim() || busy || studentCount == null} onClick={() => setShowPublish(true)}>{t('학습 범위 확정하고 게시 →')}</button>}<p className="autosave-note">{busy ? t('최대 2분까지 걸릴 수 있어요. 창을 닫지 말고 기다려 주세요.') : t('작성 중인 내용은 자동 저장됩니다.')}</p></div>}
    </section></div>
    {editingIndex !== null && exercises[editingIndex] && <ScopeExerciseEditor key={exercises[editingIndex].id} exercise={exercises[editingIndex]} number={editingIndex + 1} subject={subject} week={week} mock={showingMock} onSave={(next) => saveExercise(editingIndex, next)} onClose={closeEditor} onRegenerate={regenerateOne} onToast={onToast} t={t}/>}
    {confirmRegenerate && <div className="modal-backdrop" onClick={() => setConfirmRegenerate(false)}><section className="simple-modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}><h2>{language === 'en' ? 'Regenerate with AI' : 'AI로 연습 다시 만들기'}</h2><p>{language === 'en' ? `Replace the existing ${exercises.length} exercises with new ones?` : `기존 연습 ${exercises.length}개를 새로 만든 연습으로 바꿀까요?`}</p><div className="prof-actions"><button type="button" className="btn-ghost" onClick={() => setConfirmRegenerate(false)}>{language === 'en' ? 'Cancel' : '취소'}</button><button type="button" className="btn-solid" onClick={() => void generate()}>{language === 'en' ? 'Replace' : '바꾸기'}</button></div></section></div>}
    {showPublish && <div className="modal-backdrop" onClick={() => setShowPublish(false)}><form className="simple-modal" onSubmit={(event) => void publish(event)} role="dialog" aria-modal="true" aria-label={t('학습 범위 게시 확인')} onClick={(event) => event.stopPropagation()}><button type="button" className="modal-close" onClick={() => setShowPublish(false)}>×</button><span className="eyebrow">PUBLISH SCOPE</span><h2>{t('학습 범위를 확정할까요?')}</h2><p>{week}주차 · {courseTitle} · PDF {from}–{to}쪽</p><div className="publish-summary"><b>{topic}</b><small>연습 {exercises.length}개 · {filters.section}분반 학생 {studentCount ?? '—'}명</small></div><p>{isPublishedScope ? currentScopeStatus === 'SCHEDULED' ? t('저장하면 공개일에 수정된 내용으로 열려요.') : t('이미 공개된 범위예요. 저장하면 학생 화면에 바로 반영돼요.') : isFutureWeek ? language === 'en' ? `Students will see this scope on ${openDate(periodStartValue)}. Until then it appears locked to students.` : `${openDate(periodStartValue)} 게시 시작일에 학생들에게 공개됩니다. 그 전까지 학생 화면에는 잠금으로 보여요.` : language === 'en' ? 'Students can see this scope right away.' : '확정하면 학생들에게 바로 공개됩니다.'}</p><div className="prof-actions"><button type="button" className="btn-ghost" onClick={() => setShowPublish(false)}>{t('계속 수정')}</button><button type="submit" className="btn-solid" disabled={busy || !selectedWeekData}>{busy ? t('게시하는 중…') : isPublishedScope ? t('수정 내용 반영') : isFutureWeek ? t('게시 예약') : t('지금 게시')}</button></div></form></div>}
  </div>;
}
