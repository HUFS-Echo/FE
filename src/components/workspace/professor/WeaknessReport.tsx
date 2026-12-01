import { useEffect, useState } from 'react';
import { useProfFilters } from './ProfFilterContext';
import { useProfessorLanguage } from './ProfessorLanguageContext';
import { getErrorReport, getWeeklySummary } from '../../../api/reports';
import { useApi, ApiErrorState, ApiLoadingState, ApiEmptyState } from '../../../api/useApi';
import { displayDateRange } from './scopeDate';
type ReportRow = { name: string; students: number; count: number; rate: number | null; example: { original: string; corrected: string } | null; examples: string[] };
/** 화면의 과목 슬롯(1·2·3). 실제 courseId·sectionId는 api/reports.ts가 GET /prof/courses 기준으로 바꿔 보냅니다. */
const courseSlotForFilter = { grammar: 1, writing: 2, speaking: 3 } as const;
const subjects = { grammar: '포르투갈어 문법', writing: '포르투갈어 읽기와 쓰기', speaking: '포르투갈어 회화' } as const;
export function WeaknessReport() {
  const { filters, courseTitle } = useProfFilters(); const { t, language, serverTextVersion } = useProfessorLanguage();
  const courseSlot = courseSlotForFilter[filters.course]; const sectionNumber = Number(filters.section) || 1;
  const params = { courseId: courseSlot, sectionId: sectionNumber, week: filters.week };
  const summaryApi = useApi(() => getWeeklySummary(params), [courseSlot, sectionNumber, filters.week, serverTextVersion]);
  const reportApi = useApi(() => getErrorReport(params), [courseSlot, sectionNumber, filters.week, serverTextVersion]);
  const [open, setOpen] = useState(0); const [showAll, setShowAll] = useState(false);
  useEffect(() => { setOpen(0); setShowAll(false); }, [filters.course, filters.section, filters.week]);
  const subjectLabel = courseTitle || t(subjects[filters.course]); const weekLabel = language === 'en' ? `Week ${filters.week}` : `${filters.week}주차`;
  const report = reportApi.data;
  const reportRows: ReportRow[] = (report?.errors ?? []).map((item) => ({ name: item.label, students: item.studentCount, count: item.count, rate: item.rate, example: item.example, examples: item.moreExamples }));
  const visibleRows = showAll ? reportRows : reportRows.slice(0, 2);
  const dates = report?.startDate && report.endDate ? displayDateRange(report.startDate, report.endDate) : '';
  // 분반 이름은 응답의 section을 쓰고, 응답 전에는 필터 번호로 표시해요.
  const sectionLabel = report?.section ?? t(`${filters.section}분반`);
  const summary = summaryApi.data;
  return <div className="prof-page">
    {reportApi.error && <ApiErrorState error={reportApi.error} onRetry={reportApi.retry}/>}
    <header className="prof-page-head"><div><span className="eyebrow">WEEKLY WEAKNESS REPORT</span><h1>{t('취약점 리포트')}</h1><p>{[weekLabel, dates, subjectLabel, sectionLabel].filter(Boolean).join(' · ')}</p></div><button className="btn-ghost" onClick={() => window.print()}>{t('인쇄 / PDF 내보내기')}</button></header>
    <section className="prof-ai-card report-summary"><div className="ai-avatar"><img src="/owls/football.png" alt=""/><b>AI</b></div><div className="prof-ai-card__body"><span className="eyebrow">{t('AI 주간 분석')}{summary?.stale && <span className="report-summary__stale">{t('지난 분석')}</span>}</span>
      {summaryApi.loading ? <><h2>{t('AI가 선택한 조건을 분석하고 있어요…')}</h2><p>{t('과목·분반·주차별 데이터를 살펴보는 중입니다.')}</p></>
        // 503(AI_UNAVAILABLE) 같은 오류는 AI 카드에서만 보여 주고, 오류 유형 목록은 그대로 둡니다.
        : summaryApi.error ? <ApiErrorState error={summaryApi.error} onRetry={summaryApi.retry}/>
        // 서버가 교수 언어로 만들어 주므로 headline·body는 번역(t)하지 않아요.
        : summary ? <><h2>{summary.headline}</h2>{summary.status === 'ready' && summary.body && <p>{summary.body}</p>}</>
        : <ApiEmptyState message={t('선택한 조건의 분석 결과가 아직 없어요.')}/>}</div></section>
    <section className="prof-card"><div className="section-title"><div><h2>{t('오류 유형 상세')}</h2><p>{t('오류를 펼쳐 대표 예시를 확인하세요.')}</p></div><button className="btn-solid" onClick={() => setShowAll((current) => !current)} disabled={!reportRows.length}>{t(showAll ? '상위만 보기' : '전체 보기')}</button></div>
      <div className="weakness-list">{reportApi.loading ? <ApiLoadingState label={t('주간 오류 데이터를 불러오는 중…')}/> : reportRows.length ? visibleRows.map((row, index) => <article className="weakness-item" key={`${row.name}-${index}`}>
        <button className="weakness-item__head" onClick={() => setOpen(open === index ? -1 : index)}><span className="rank">{String(index + 1).padStart(2, '0')}</span><b>{t(row.name)}</b><span>{row.students} {t('명')} · {row.count}{t('건')}</span><strong>{row.rate == null ? '—' : `${row.rate}%`}</strong><i>{open === index ? '−' : '＋'}</i></button>
        {row.example && <div className="correction-pair"><span className="strike">{row.example.original}</span><span>→</span><b>{row.example.corrected}</b><small>{t('다음 수업에 반영')}</small></div>}
        {open === index && row.examples.length > 0 && <div className="weakness-examples"><b>{t('추가 오답 예시')}</b>{row.examples.map((example, i) => <p key={`${example}-${i}`}>“{example}”</p>)}</div>}
      </article>) : !reportApi.error && <ApiEmptyState message={t('선택한 조건의 취약점 데이터가 아직 없어요.')}/>}</div>
    </section>
  </div>;
}
