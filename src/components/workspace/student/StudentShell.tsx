import { useEffect, useRef, useState } from 'react';
import type { Session } from '../../../lib/session';
import type { SubjectId } from '../../../config/learning';
import { getStudentCourses } from '../../../api/studentCourses';
import { ApiEmptyState, useApi } from '../../../api/useApi';
import { createCustomPractice } from '../../../api/customPractice';
import { StudentSidebar, type StudentNavKey } from './StudentSidebar';
import { StudentHome } from './StudentHome';
import { ReadingPractice } from './ReadingPractice';
import { WritingPractice } from './WritingPractice';
import { SpeakingPractice } from './SpeakingPractice';
import { PracticeSummary, type SummaryData } from './PracticeSummary';
import { CorrectionHistory, type HistoryTab } from './CorrectionHistory';
import { CustomPractice } from './CustomPractice';
import { getLastVocabWeek } from '../../../api/vocabulary';
import { Vocabulary } from './Vocabulary';
import { VocabularyTest } from './VocabularyTest';
import { VocabularyResult } from './VocabularyResult';
import { StudentProfile } from '../profile/MyPages';
type View = 'home' | 'grammar' | 'writing' | 'speaking' | 'summary' | 'history' | 'me' | 'customPractice' | 'vocabulary' | 'vocabTest' | 'vocabResult';
type Props = { session: Session; path: string; onNavigate: (path: string) => void; onToast: (message: string) => void; onSessionUpdate: (session: Session) => void; onLogout: () => void; onReset: () => void; onReplay: () => void };
const typeForSubject: Record<SubjectId, 'GRAMMAR' | 'WRITING' | 'SPEAKING'> = { grammar: 'GRAMMAR', writing: 'WRITING', speaking: 'SPEAKING' };
function viewFromPath(path: string): View {
  if (path === '/student/vocabulary/test/result') return 'vocabResult';
  if (path === '/student/vocabulary/test') return 'vocabTest';
  if (path === '/student/vocabulary' || path === '/student/vocabulary/wrong') return 'vocabulary';
  if (path.startsWith('/student/course/')) return 'home';
  if (path.startsWith('/student/practice/custom')) return 'customPractice';
  if (path.startsWith('/student/practice/')) { const subject = path.split('/')[3]; return subject === 'writing' || subject === 'speaking' ? subject : 'grammar'; }
  if (path === '/student/history') return 'history';
  if (path === '/student/me') return 'me';
  if (path === '/student/summary' || path.startsWith('/student/summary/')) return 'summary';
  return 'home';
}
function subjectFromPath(path: string): SubjectId | null {
  const subject = path.split('/')[3];
  if (!(path.startsWith('/student/practice/') || path.startsWith('/student/course/') || path.startsWith('/student/summary/'))) return null;
  if (subject === 'grammar' || subject === 'reading') return 'grammar';
  return subject === 'writing' || subject === 'speaking' ? subject : null;
}
function pathForView(view: View, subject: SubjectId, practiceId?: number): string {
  if (view === 'vocabulary') return '/student/vocabulary';
  if (view === 'vocabTest') return '/student/vocabulary/test';
  if (view === 'vocabResult') return '/student/vocabulary/test/result';
  if (view === 'home') return `/student/course/${subject}`;
  if (view === 'customPractice') return practiceId ? `/student/practice/custom/${practiceId}` : '/student/practice/custom';
  if (view === 'grammar' || view === 'writing' || view === 'speaking') return `/student/practice/${view}`;
  if (view === 'summary') return `/student/summary/${subject}`;
  return `/student/${view}`;
}
export function StudentShell({ session, path, onNavigate, onToast, onSessionUpdate, onLogout, onReset, onReplay }: Props) {
  const coursesApi = useApi(() => getStudentCourses(), [session.email]);
  const [view, setView] = useState<View>(() => viewFromPath(path));
  const [subject, setSubject] = useState<SubjectId>(() => subjectFromPath(path) ?? 'grammar');
  const [summary, setSummary] = useState<SummaryData | null>(() => { try { return JSON.parse(sessionStorage.getItem('hufs-echo.practice-summary.v1') || 'null') as SummaryData | null; } catch { return null; } });
  // 단어 테스트를 볼 주차(전체면 null). 새로고침해도 풀던 테스트의 주차로 이어집니다.
  const [vocabWeek, setVocabWeek] = useState<number | null>(() => getLastVocabWeek());
  const [practiceSetId, setPracticeSetId] = useState<number | string | undefined>();
  /** 주차 목록의 "복습하기"로 연 경우(주차 복습 문제) */
  const [practiceReview, setPracticeReview] = useState<{ week?: number } | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  const customPracticeId = Number(path.split('/')[4]) || undefined;
  /** 교정 기록에서 마지막으로 고른 주차(맞춤 연습에서 돌아올 때 같은 탭을 보여 주려고 기억해요). */
  const [historyWeek, setHistoryWeek] = useState<HistoryTab | null>(null);
  useEffect(() => { const refresh = () => coursesApi.retry(); window.addEventListener('hufs-demo-change', refresh); return () => window.removeEventListener('hufs-demo-change', refresh); }, [coursesApi.retry]);
  useEffect(() => {
    const nextView = viewFromPath(path);
    const nextSubject = subjectFromPath(path);
    if (/\/student\/(course|practice|summary)\/reading(?:\/|$)/.test(path)) { onNavigate(path.replace('/reading', '/grammar')); return; }
    if (nextView === 'customPractice' && !customPracticeId) { void createCustomPractice(null, 5).then((practice) => onNavigate(pathForView('customPractice', subject, practice.practiceId))); return; }
    if (nextView === 'summary' && !summary) { setView('home'); onNavigate('/student'); return; }
    const requestedSubject = nextSubject ?? subject;
    const needsCourse = nextView === 'home' || nextView === 'grammar' || nextView === 'writing' || nextView === 'speaking';
    if (needsCourse && coursesApi.data && coursesApi.data.courses.some((course) => course.enrolled)) {
      const selected = coursesApi.data.courses.find((course) => course.type === typeForSubject[requestedSubject]);
      if (!selected?.enrolled) {
        const firstAvailable = coursesApi.data.courses.find((course) => course.enrolled);
        const fallback: SubjectId = firstAvailable?.type === 'WRITING' ? 'writing' : firstAvailable?.type === 'SPEAKING' ? 'speaking' : 'grammar';
        setSubject(fallback); setView('home'); onNavigate(pathForView('home', fallback)); return;
      }
    }
    if (nextSubject) setSubject(nextSubject);
    setView(nextView);
  }, [path, summary, onNavigate, customPracticeId, subject, coursesApi.data]);
  useEffect(() => { mainRef.current?.scrollTo({ top: 0, behavior: 'auto' }); }, [view]);
  const isVocabView = view === 'vocabulary' || view === 'vocabTest' || view === 'vocabResult';
  const active: StudentNavKey | null = isVocabView ? null : view === 'home' ? 'home' : view === 'history' || view === 'me' ? view : 'practice';
  function navigate(nextView: View, nextSubject = subject, setId?: number | string, review: { week?: number } | null = null) { if (nextSubject !== subject) setSubject(nextSubject); setPracticeSetId(setId); setPracticeReview(review); setView(nextView); onNavigate(pathForView(nextView, nextSubject)); }
  function openPractice(requestedId: SubjectId | 'reading', setId?: number | string, options: { review?: boolean; week?: number } = {}) {
    const id: SubjectId = requestedId === 'reading' ? 'grammar' : requestedId;
    const course = coursesApi.data?.courses.find((item) => item.type === typeForSubject[id]);
    if (course && !course.enrolled) { onToast('연결되지 않은 과목이에요. 마이페이지에서 다시 연결해 주세요.'); navigate('home', subject); return; }
    navigate(id, id, setId, options.review ? { week: options.week } : null);
  }
  function handleNavigate(key: StudentNavKey) { if (key === 'practice') navigate(subject, subject); else navigate(key); }
  /** 교정 기록의 주차 배너에서 시작: 그 주차에 틀린 문제로 맞춤 연습을 만들고 맞춤 연습 화면으로 갑니다. */
  function startCustomPractice(week: HistoryTab) { setHistoryWeek(week); void createCustomPractice(null, 10, week).then((practice) => onNavigate(pathForView('customPractice', subject, practice.practiceId))).catch((reason: unknown) => onToast(reason instanceof Error ? reason.message : '맞춤 연습을 만들지 못했어요.')); }
  /** 맞춤 연습에서 교정 기록으로 돌아갈 때 같은 주차 탭이 선택되게 합니다. */
  function backToHistory(week?: HistoryTab | null) { if (week != null) setHistoryWeek(week); navigate('history'); }
  function complete(data: SummaryData) { setSummary(data); sessionStorage.setItem('hufs-echo.practice-summary.v1', JSON.stringify(data)); navigate('summary', data.subject); }
  // 수강 가능한 과목이 하나도 없으면 포르투갈어 화면 대신 안내만 보여 줍니다(마이페이지는 그대로 사용).
  const noCourses = !!coursesApi.data && !coursesApi.data.courses.some((course) => course.enrolled);
  return <div className="student-shell"><StudentSidebar subject={subject} active={active} onNavigate={handleNavigate} onSubjectChange={(id) => navigate('home', id)} showVocabCard={!noCourses} vocabActive={isVocabView} onOpenVocabulary={() => navigate('vocabulary')} /><main className="student-main" ref={mainRef}>
    {noCourses && view !== 'me' && <ApiEmptyState message="지금 수강할 수 있는 자료가 없습니다." />}
    {!noCourses && view === 'home' && <StudentHome session={session} subject={subject} onOpen={openPractice} />}
    {!noCourses && view === 'grammar' && <ReadingPractice key={`g-${practiceReview ? 'review' : 'lesson'}-${practiceSetId ?? ''}`} setId={practiceSetId} reviewOpen={practiceReview} onBack={() => navigate('home')} onComplete={complete} onToast={onToast} />}
    {!noCourses && view === 'writing' && <WritingPractice key={`w-${practiceReview ? 'review' : 'lesson'}-${practiceSetId ?? ''}`} setId={practiceSetId} reviewOpen={practiceReview} onBack={() => navigate('home')} onComplete={complete} onToast={onToast} />}
    {!noCourses && view === 'speaking' && <SpeakingPractice key={`s-${practiceReview ? 'review' : 'lesson'}-${practiceSetId ?? ''}`} setId={practiceSetId} reviewOpen={practiceReview} onBack={() => navigate('home')} onComplete={complete} onToast={onToast} />}
    {!noCourses && view === 'summary' && summary && <PracticeSummary data={summary} onHome={() => navigate('home')} />}
    {!noCourses && view === 'customPractice' && customPracticeId && <CustomPractice key={customPracticeId} practiceId={customPracticeId} onBack={backToHistory} />}
    {!noCourses && view === 'vocabulary' && <Vocabulary filter={path === '/student/vocabulary/wrong' ? 'wrong' : 'all'} onOpenTest={(week) => { setVocabWeek(week); navigate('vocabTest'); }} onFilterChange={(filter) => onNavigate(filter === 'wrong' ? '/student/vocabulary/wrong' : '/student/vocabulary')} onToast={onToast} />}
    {!noCourses && view === 'vocabTest' && <VocabularyTest week={vocabWeek} onQuit={() => navigate('vocabulary')} onFinish={() => navigate('vocabResult')} />}
    {!noCourses && view === 'vocabResult' && <VocabularyResult onBackToVocabulary={() => navigate('vocabulary')} onRetest={(week) => { setVocabWeek(week); navigate('vocabTest'); }} onToast={onToast} />}
    {!noCourses && view === 'history' && <CorrectionHistory subject={subject} initialWeek={historyWeek} onWeekChange={setHistoryWeek} onStartPractice={startCustomPractice} onToast={onToast} />}
    {view === 'me' && <StudentProfile session={session} onSessionUpdate={onSessionUpdate} onToast={onToast} onLogout={onLogout} onReset={onReset} onReplay={onReplay} />}
  </main></div>;
}
