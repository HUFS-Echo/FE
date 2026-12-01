import type { PracticeSummary as ApiPracticeSummary, SubmitResponse } from '../../../api/types';
import { getClassPosition, type ClassPosition } from '../../../api/classPosition';
import { useApi } from '../../../api/useApi';

export type SubjectId = 'grammar' | 'writing' | 'speaking';
export type SummaryData = {
  subject: SubjectId;
  weekLabel?: string;
  title: string;
  message: string;
  stats: { label: string; value: string; suffix?: string }[];
  correctionsTitle?: string;
  emptyCorrectionsMessage?: string;
  corrections: { original: string; corrected: string }[];
  responseData?: { results: SubmitResponse['results']; completion: ApiPracticeSummary };
  /** 제출을 마친 attemptId(#58 반 위치 조회에 씀). 목 모드는 "mock-{과목}" */
  attemptId: string;
};

type Props = { data: SummaryData; onHome: () => void };
const SUBJECT_NAMES: Record<SubjectId, string> = { grammar: '포르투갈어 문법', writing: '포르투갈어 읽기와 쓰기', speaking: '포르투갈어 회화' };

export function PracticeSummary({ data, onHome }: Props) {
  // #58: 이번 제출의 반 위치. 오류(404·409 등)가 나면 카드만 숨기고 나머지 화면은 그대로 둬요.
  const positionApi = useApi(() => getClassPosition(data.attemptId), [data.attemptId]);
  const position = positionApi.data;
  // 자유·맞춤 연습·복습(not_lesson)이거나 문항이 없는 제출(myAccuracy null)이면 카드를 숨깁니다.
  const showPosition = Boolean(position && position.status === 'ready' && position.myAccuracy != null);
  return (
    <div className="summary">
      <section className="summary__hero">
        <div className="summary__hero-copy">
          <p className="eyebrow">{SUBJECT_NAMES[data.subject]} · {data.weekLabel ?? '연습'}</p>
          <h1>{data.title}</h1>
          <p>{data.message}</p>
        </div>
        <img src="/owls/football.png" alt="" draggable={false} />
      </section>

      <div className="summary__stats">
        {data.stats.map((stat) => (
          <div className="summary-stat" key={stat.label}>
            <span>{stat.label}</span>
            <b>{stat.value}{stat.suffix && <small>{stat.suffix}</small>}</b>
          </div>
        ))}
      </div>

      <div className="summary__grid">
        <section className="summary__card">
          <header className="block-head block-head--small">
            <div><p className="eyebrow">REVISÃO</p><h2>{data.correctionsTitle ?? '오늘 틀린 문제'}</h2></div>
            <span className="block-head__meta">{data.corrections.length}개</span>
          </header>
          {data.corrections.length > 0 ? (
            <div className="summary-corrections">
              {data.corrections.map((correction) => (
                <div className="summary-correction" key={`${correction.original}-${correction.corrected}`}>
                  <p><span className="strike">{correction.original}</span><ArrowIcon /><b>{correction.corrected}</b></p>
                </div>
              ))}
            </div>
          ) : <p className="summary__empty">{data.emptyCorrectionsMessage ?? '틀린 문제가 없어요. 완벽해요!'}</p>}
        </section>
        {showPosition && position && <ClassPositionCard position={position} />}
      </div>

      <div className="summary__actions"><button type="button" className="btn-ghost" onClick={onHome}>홈으로</button></div>
    </div>
  );
}

/** "반에서 나의 위치" — 내 정확도와 반 평균을 막대로 비교합니다. 다른 학생의 이름·점수는 보여 주지 않아요. */
export function ClassPositionCard({ position }: { position: ClassPosition }) {
  const myAccuracy = position.myAccuracy ?? 0;
  const average = position.classAverage;
  // 반 평균이 있을 때만 비교해서 색을 정해요(낮으면 빨강, 같거나 높으면 파랑).
  const below = average != null && myAccuracy < average;
  const clamp = (value: number) => Math.max(0, Math.min(100, value));
  return (
    <section className={`class-position${position.isSample ? ' is-sample' : ''}`} aria-labelledby="class-position-title">
      <header className="class-position__head">{position.section && <span>CLASS · {position.section}</span>}<h2 id="class-position-title">반에서 나의 위치</h2></header>
      <div className="class-position__bars" role="img" aria-label={average != null ? `내 정확도 ${myAccuracy}%, 반 평균 ${average}%` : `내 정확도 ${myAccuracy}%, 반 평균은 아직 비교할 만큼 모이지 않았어요`}>
        <div className="class-position__row" aria-hidden="true"><span className="class-position__label">내 정확도</span><span className="class-position__track"><i className={below ? 'is-low' : 'is-high'} style={{ width: `${clamp(myAccuracy)}%` }} /></span><b>{myAccuracy}%</b></div>
        {average != null
          ? <div className="class-position__row" aria-hidden="true"><span className="class-position__label">반 평균</span><span className="class-position__track"><i className="is-average" style={{ width: `${clamp(average)}%` }} /></span><b>{average}%</b></div>
          : <div className="class-position__row" aria-hidden="true"><span className="class-position__label">반 평균</span><span className="class-position__pending">아직 비교할 만큼 모이지 않았어요</span></div>}
      </div>
      {/* message는 서버가 학생 언어로 만들어 줘요(번역하지 않음). */}
      <p className="class-position__message">{position.message} (다른 학생의 이름과 점수는 보이지 않아요)</p>
      {position.isSample && <p className="class-position__sample">ⓘ 지금 보이는 값은 예시(목업) 데이터예요. 반 위치 기능은 준비 중이에요.</p>}
    </section>
  );
}

function ArrowIcon() {
  return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
