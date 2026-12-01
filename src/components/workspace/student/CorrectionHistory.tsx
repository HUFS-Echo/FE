import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError } from '../../../api/client';
import { useApi, ApiErrorState, ApiLoadingState } from '../../../api/useApi';
import { getCorrections, reportCorrection } from '../../../api/corrections';
import { FORMAT_LABELS } from '../../../api/practiceSets';
import { getCourseIdFromLegacySubject, getCourseWeeks } from '../../../api/studentCourses';
import type { Correction, FeedbackReportType } from '../../../api/types';
import type { SubjectId } from '../../../config/learning';

/** 교정 기록 탭: 주차(숫자) 또는 자유 연습('free') */
export type HistoryTab = number | 'free';
type Props = {
  subject: SubjectId;
  onToast: (message: string) => void;
  /** 맞춤 연습에서 돌아올 때 다시 보여 줄 탭 */
  initialWeek?: HistoryTab | null;
  onWeekChange?: (week: HistoryTab) => void;
  /** 주차(또는 자유 연습) 배너의 "맞춤 연습 시작" */
  onStartPractice: (week: HistoryTab) => void;
};
// 값(type)은 그대로 두고 화면 문구만 바꿉니다. 교수 화면의 신고 유형 라벨은 이번 작업에서 바꾸지 않아요.
const reportTypes: Array<{ type: FeedbackReportType; label: string }> = [
  { type: 'OVER_CORRECTION', label: '맞게 썼는데 틀렸다고 나왔어요' },
  { type: 'TERM_CONFUSION', label: '설명이 이상해요' },
  { type: 'WRONG_CORRECTION', label: '교정한 문장이 틀린 것 같아요' },
  { type: 'OTHER', label: '기타' },
];

function formatCorrectionDate(value: string): string {
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return '날짜 미정';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return '오늘';
  if (date.toDateString() === yesterday.toDateString()) return '어제';
  return `${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
}

export function CorrectionHistory({ subject, onToast, initialWeek, onWeekChange, onStartPractice }: Props) {
  const [week, setWeek] = useState<HistoryTab | null>(initialWeek ?? null);
  const [filterEdges, setFilterEdges] = useState({ left: false, right: false });
  const [reporting, setReporting] = useState<Correction | null>(null);
  const [reportType, setReportType] = useState<FeedbackReportType | null>(null);
  const [comment, setComment] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportError, setReportError] = useState('');
  const tabRefs = useRef(new Map<HistoryTab, HTMLButtonElement>());
  const filtersRef = useRef<HTMLDivElement>(null);
  /** 처음 고른 주차(이번 주)에 기록이 없으면 한 번만 가장 최근 기록 주차로 옮깁니다. 직접 고른 탭은 그대로 둬요. */
  const autoPick = useRef(initialWeek == null);
  const isFree = week === 'free';
  const courseId = getCourseIdFromLegacySubject(subject);
  const weeksApi = useApi(() => getCourseWeeks(courseId), [courseId]);
  // 교정 기록은 선택한 과목(courseId)의 주차별 오답만 보여 줍니다. 과목을 바꾸면 다시 조회해요. 주차 없이 전체를 부르지 않아요.
  // 자유 연습 탭은 week=free로 같은 과목의 자유 연습 교정만 불러와요.
  const corrections = useApi(() => week == null ? Promise.resolve(null) : getCorrections({ courseId, week }), [courseId, week]);
  // '자유 연습' 탭은 hasFreePractice가 true일 때만 보여 줘요. 탭을 바꾸는 동안(응답 전)에는 마지막 값을 유지합니다.
  const [hasFreePractice, setHasFreePractice] = useState(false);
  useEffect(() => { setHasFreePractice(false); }, [courseId]);
  useEffect(() => { if (corrections.data) setHasFreePractice(corrections.data.hasFreePractice ?? false); }, [corrections.data]);
  const showFreeTab = isFree || hasFreePractice;
  const items = corrections.data?.items ?? [];
  const weeks = weeksApi.data?.weeks ?? [];
  const currentWeek = weeksApi.data?.currentWeek ?? null;
  const weekInfo = weeks.find((item) => item.week === week);
  const isThisWeek = typeof week === 'number' && week === currentWeek;

  // 주차 목록을 받으면 이번 주(없으면 열린 주차 중 가장 최근)를 고릅니다.
  useEffect(() => {
    if (week != null || !weeksApi.data) return;
    const open = weeksApi.data.weeks.filter((item) => item.status !== 'LOCKED');
    const pick = open.some((item) => item.week === weeksApi.data?.currentWeek) ? weeksApi.data.currentWeek : open.at(-1)?.week ?? weeksApi.data.weeks[0]?.week;
    if (pick != null) setWeek(pick);
  }, [weeksApi.data, week]);

  useEffect(() => {
    // 자유 연습 탭은 처음 선택·자동 이동 대상이 아니에요.
    if (!autoPick.current || !corrections.data || typeof week !== 'number') return;
    autoPick.current = false;
    if (corrections.data.items.length > 0) return;
    const withRecords = corrections.data.weeks.filter((value) => value !== week && weeks.some((item) => item.week === value && item.status !== 'LOCKED'));
    const latest = withRecords.filter((value) => currentWeek == null || value <= currentWeek).at(-1) ?? withRecords.at(-1);
    if (latest != null) setWeek(latest);
  }, [corrections.data, week, weeks, currentWeek]);

  useEffect(() => { if (week != null) onWeekChange?.(week); }, [week, onWeekChange]);

  useEffect(() => {
    const scroller = filtersRef.current;
    const selectedTab = week != null ? tabRefs.current.get(week) : undefined;
    if (!scroller || !selectedTab) return;
    const scrollerBounds = scroller.getBoundingClientRect();
    const tabBounds = selectedTab.getBoundingClientRect();
    const horizontalDelta = tabBounds.left < scrollerBounds.left
      ? tabBounds.left - scrollerBounds.left
      : tabBounds.right > scrollerBounds.right
        ? tabBounds.right - scrollerBounds.right
        : 0;
    if (horizontalDelta) scroller.scrollTo({ left: scroller.scrollLeft + horizontalDelta, behavior: 'smooth' });
  }, [week, weeks.length]);

  useEffect(() => {
    const scroller = filtersRef.current;
    if (!scroller) return;
    const updateEdges = () => {
      const maxScrollLeft = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
      const left = scroller.scrollLeft > 1;
      const right = scroller.scrollLeft < maxScrollLeft - 1;
      setFilterEdges((current) => current.left === left && current.right === right ? current : { left, right });
    };
    updateEdges();
    scroller.addEventListener('scroll', updateEdges, { passive: true });
    window.addEventListener('resize', updateEdges);
    const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateEdges);
    resizeObserver?.observe(scroller);
    return () => {
      scroller.removeEventListener('scroll', updateEdges);
      window.removeEventListener('resize', updateEdges);
      resizeObserver?.disconnect();
    };
  }, [weeks.length]);

  useEffect(() => {
    if (!reporting || submittingReport) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setReporting(null);
        setReportType(null);
        setComment('');
        setReportError('');
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [reporting, submittingReport]);

  const selectWeek = (value: HistoryTab) => { autoPick.current = false; setWeek(value); };
  const openReport = (item: Correction) => {
    setReporting(item);
    setReportType(null);
    setComment('');
    setReportError('');
  };
  const closeReport = () => {
    if (submittingReport) return;
    setReporting(null);
    setReportType(null);
    setComment('');
    setReportError('');
  };
  const submitReport = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!reporting || !reportType || (reportType === 'OTHER' && !comment.trim()) || submittingReport) return;
    setSubmittingReport(true);
    setReportError('');
    try {
      await reportCorrection(reporting.correctionId, { type: reportType, comment: comment.trim() });
      corrections.retry();
      setReporting(null);
      setReportType(null);
      setComment('');
      onToast('AI 오류 신고를 보냈어요. 교수님이 확인할 거예요.');
    } catch (error) {
      if (error instanceof ApiError && error.errorCode === 'ALREADY_REPORTED') {
        corrections.retry();
        setReporting(null);
        setReportType(null);
        setComment('');
        onToast('이미 신고한 교정이에요.');
      } else {
        setReportError(error instanceof ApiError && error.errorCode === 'REPORT_NO_COURSE' ? error.message : '보내지 못했어요. 잠시 후 다시 시도해 주세요.');
      }
    } finally {
      setSubmittingReport(false);
    }
  };

  const loading = weeksApi.loading || (week != null && corrections.loading && !corrections.data);
  const weekLabel = week === 'free' ? '자유 연습' : week != null ? `${week}주차` : '';
  return <div className="history">
    <header className="page-head"><div><p className="eyebrow">REVISÃO · {weekLabel ? `${weekLabel} 기록` : '기록'}</p><h1>교정 기록</h1><p className="page-head__sub">주차별로 틀렸던 문제를 모아봤어요. 주차마다 AI 맞춤 연습으로 같은 실수를 다시 풀어보세요.</p></div></header>
    <div className={`history__filter-wrap${filterEdges.left ? ' has-overflow-left' : ''}${filterEdges.right ? ' has-overflow-right' : ''}`}><div className="history__filters" ref={filtersRef} role="group" aria-label="주차 선택">
      {showFreeTab && <>
        <button ref={(node) => { if (node) tabRefs.current.set('free', node); else tabRefs.current.delete('free'); }} type="button" className={isFree ? 'is-active' : ''} aria-pressed={isFree} onClick={() => selectWeek('free')}>자유 연습</button>
        <span className="history__filters-divider" aria-hidden="true" />
      </>}
      {weeks.map((item) => <button ref={(node) => { if (node) tabRefs.current.set(item.week, node); }} key={item.week} type="button" className={`${week === item.week ? 'is-active' : ''} ${item.status === 'LOCKED' ? 'is-locked' : ''}`} aria-pressed={week === item.week} disabled={item.status === 'LOCKED'} onClick={() => selectWeek(item.week)}>{item.week}주차</button>)}
    </div></div>

    {week != null && !weeksApi.error && <section className="history-week-banner" aria-label={`${weekLabel} 맞춤 연습`}>
      <img className="history-week-banner__boo" src="/owls/boo-writing.png" alt="" aria-hidden="true" draggable={false} />
      <div className="history-week-banner__copy">
        <p className="history-week-banner__title"><span className="history-week-banner__chip">AI 맞춤 연습</span><b>{weekLabel} 맞춤 연습</b></p>
        <p className="history-week-banner__desc">{isFree ? (corrections.data && items.length === 0 ? '자유 연습에서 틀린 문제가 아직 없어요.' : '자유 연습에서 틀린 문제를 바탕으로 AI가 같은 실수 유형의 새 문제를 만들어요.') : corrections.data && items.length === 0 ? '이 주차에는 틀린 문제가 없어요.' : `${isThisWeek ? '이번 주에' : `${week}주차에`} 틀린 문제를 바탕으로 AI가 같은 실수 유형의 새 문제를 만들어요.`}</p>
      </div>
      <button type="button" className="btn-solid history-week-banner__start" disabled={!corrections.data || items.length === 0} onClick={() => onStartPractice(week)}>맞춤 연습 시작<ArrowIcon /></button>
    </section>}

    <div className="history__grid"><div className="history__list">
      {loading ? <ApiLoadingState label="교정 기록을 불러오는 중…" /> : weeksApi.error ? <ApiErrorState error={weeksApi.error} onRetry={weeksApi.retry} /> : corrections.error ? <ApiErrorState error={corrections.error} onRetry={() => { corrections.retry(); window.dispatchEvent(new Event('hufs-demo-change')); }} /> : week == null ? <p className="history__empty">아직 열린 주차가 없어요.</p> : <>
        {isFree
          ? <header className="history-week-head"><span className="history-week-head__no">FREE</span><h2>자유 연습</h2>{items.length > 0 && <span className="history-week-head__count">틀린 문제 {items.length}</span>}</header>
          : <header className="history-week-head"><span className="history-week-head__no">{String(week).padStart(2, '0')}주차</span>{weekInfo?.title && <h2>{weekInfo.title}</h2>}<span className="history-week-head__count">틀린 문제 {items.length}</span></header>}
        {items.length === 0
          ? isFree ? <div className="history__empty history__empty--free"><b>자유 연습 교정 기록이 아직 없어요.</b><small>자유 연습에서 틀린 문장이 생기면 여기에 모여요.</small></div> : <p className="history__empty">{week}주차에 틀린 문제가 아직 없어요.</p>
          : items.map((item) => <MistakeCard key={item.correctionId} item={item} free={isFree} onReport={() => openReport(item)} />)}
      </>}
    </div></div>
    {reporting && <div className="modal-backdrop" onClick={closeReport}>
      <form className="simple-modal history-report-modal" role="dialog" aria-modal="true" aria-labelledby="history-report-title" onSubmit={(event) => void submitReport(event)} onClick={(event) => event.stopPropagation()}>
        <button type="button" className="modal-close" aria-label="닫기" disabled={submittingReport} onClick={closeReport}>×</button>
        <h2 id="history-report-title">AI 오류 신고하기</h2>
        <p>AI 교정이 이상하면 담당 교수님께 알려 주세요. 교수님이 확인하고 교정을 바로잡아요.</p>
        <div className="history-report__summary"><p className="history-item__line"><span className="strike">{reporting.original}</span><ArrowIcon /><b>{reporting.corrected}</b></p></div>
        <fieldset className="history-report__fieldset" disabled={submittingReport}>
          <legend>어떤 점이 이상한가요?</legend>
          <div className="history-report__options">{reportTypes.map((option) => <label className="history-report__option" key={option.type}>
            <input type="radio" name="feedback-report-type" value={option.type} checked={reportType === option.type} onChange={() => { setReportType(option.type); setReportError(''); }} />
            <span>{option.label}</span>
          </label>)}</div>
        </fieldset>
        <label className="history-report__comment">의견 (선택){reportType === 'OTHER' ? ' · 필수' : ''}
          <textarea value={comment} maxLength={200} rows={4} placeholder="어떤 점이 이상했는지 적어 주세요." disabled={submittingReport} onChange={(event) => { setComment(event.target.value); setReportError(''); }} />
        </label>
        <div className="history-report__counter" aria-live="polite">{comment.length}/200</div>
        {reportError && <p className="history-report__error" role="alert">{reportError}</p>}
        <div className="prof-actions"><button type="button" className="btn-ghost" disabled={submittingReport} onClick={closeReport}>취소</button><button type="submit" className="btn-solid" disabled={!reportType || (reportType === 'OTHER' && !comment.trim()) || submittingReport}>{submittingReport ? '보내는 중…' : 'AI 오류 신고하기'}</button></div>
      </form>
    </div>}
  </div>;
}

/** 틀린 문제 카드: 틀렸던 문제 → 내 답 → 교정 → 해설 → AI 오류 신고 */
function MistakeCard({ item, free = false, onReport }: { item: Correction; free?: boolean; onReport: () => void }) {
  // 자유 연습 탭에서는 과목명 자리에 "자유 연습"을 보여 줍니다.
  const source = free ? '자유 연습' : item.courseTitle;
  // 문제를 찾을 수 없는 교정(작문·회화 기능 등)은 세 칸이 모두 null이라 박스와 유형 칩을 숨깁니다.
  const hasProblem = Boolean(item.instruction || item.prompt);
  // questionType은 문항 형식 코드예요. 화면 이름은 FORMAT_LABELS로 붙입니다.
  const typeLabel = item.questionType ? FORMAT_LABELS[item.questionType] ?? item.questionType : null;
  // prompt는 포르투갈어(문장·대화·대본·지문)일 수도, 한국어(써야 할 내용·상황 설명)일 수도 있어요.
  const promptLang = item.prompt && /[ㄱ-ㅎ가-힣]/.test(item.prompt) ? 'ko' : 'pt';
  return <article className="history-item history-mistake">
    <div className="history-mistake__meta"><span>{formatCorrectionDate(item.createdAt)}</span>{source && <><i aria-hidden="true">·</i><span>{source}</span></>}{typeLabel && <span className="history-mistake__type">{typeLabel}</span>}</div>
    {hasProblem && <div className="history-mistake__problem"><span className="history-mistake__label">틀렸던 문제</span>{item.instruction && <p className="history-mistake__instruction">{item.instruction}</p>}{item.prompt && <p className="history-mistake__prompt" lang={promptLang}>{item.prompt}</p>}</div>}
    <p className="history-mistake__line"><span className="history-mistake__chip is-mine">내 답</span><span className="strike" lang="pt">{item.original}</span><ArrowIcon /><span className="history-mistake__chip is-fixed">교정</span><b lang="pt">{item.corrected}</b></p>
    {item.reviewStatus === 'AI_ERROR' && <span className="history-mistake__review">AI 오류로 확인됨</span>}
    {item.reviewStatus === 'CUSTOM' && <span className="history-mistake__review">교수님이 고친 교정</span>}
    <p className="history-mistake__note">{item.explanation}</p>
    <div className="history-mistake__foot">{item.reviewStatus ? null : item.reported ? <span className="history-mistake__reported">AI 오류 신고함 · 교수님 확인 중</span> : <button type="button" className="history-mistake__report" onClick={onReport}>⚑ AI 오류 신고하기</button>}</div>
  </article>;
}

function ArrowIcon() {
  return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
