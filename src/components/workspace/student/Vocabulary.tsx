import { useEffect, useMemo, useState } from 'react';
import { ApiErrorState, ApiLoadingState, useApi } from '../../../api/useApi';
import { getTodayVocab, getVocabMistakes, getVocabulary, type VocabList, type VocabMistakes } from '../../../api/vocabulary';
import { ArrowRightIcon, Boo, Bubble, SpeakerIcon, myAnswerLabel, useVocabAudio } from './VocabularyParts';

type Props = {
  /** 'wrong'이면 틀렸던 단어만 보여 줍니다. */
  filter: 'all' | 'wrong';
  /** 지금 고른 주차 탭(전체면 null)으로 단어 테스트를 시작합니다. */
  onOpenTest: (week: number | null) => void;
  onFilterChange: (filter: 'all' | 'wrong') => void;
  onToast: (message: string) => void;
};

export function Vocabulary({ filter, onOpenTest, onFilterChange, onToast }: Props) {
  const wrongOnly = filter === 'wrong';
  const [week, setWeek] = useState<number | null>(null);
  // 단어장은 서버가 주차별로 걸러 주고, 틀린 단어는 한 번에 받아 화면에서 주차로 거릅니다.
  const listApi = useApi<VocabList | VocabMistakes>(() => wrongOnly ? getVocabMistakes() : getVocabulary(week ?? undefined), [wrongOnly, wrongOnly ? null : week]);
  const todayApi = useApi(() => getTodayVocab().catch(() => null), []);
  const audio = useVocabAudio(onToast);
  useEffect(() => { setWeek(null); }, [wrongOnly]);

  const data = listApi.data;
  const total = data?.total ?? 0;
  const weeks = useMemo(() => {
    if (!data) return [];
    if ('weeks' in data) return data.weeks;
    const counts = new Map<number, number>();
    data.words.forEach((word) => counts.set(word.week, (counts.get(word.week) ?? 0) + 1));
    return [...counts.entries()].sort((a, b) => a[0] - b[0]).map(([value, count]) => ({ week: value, count }));
  }, [data]);
  const words = useMemo(() => (data?.words ?? []).filter((word) => !wrongOnly || week === null || word.week === week), [data, wrongOnly, week]);
  const todayId = todayApi.data?.id ?? null;

  return <section className="vocab" aria-labelledby="vocab-title">
    <header className="page-head">
      <div>
        <p className="eyebrow">VOCABULÁRIO · PORTUGUÊS A1</p>
        <h1 id="vocab-title">단어장</h1>
        <p className="page-head__sub">수업과 교정에서 만난 단어를 주차별로 모아뒀어요.</p>
      </div>
      {!wrongOnly && <button type="button" className="btn-solid" onClick={() => onFilterChange('wrong')}>틀렸던 단어 보기<ArrowRightIcon /></button>}
    </header>

    {wrongOnly && <p className="vocab__filter"><b>틀렸던 단어</b><button type="button" className="text-link" onClick={() => onFilterChange('all')}>전체 보기</button></p>}

    {!data && listApi.loading && <ApiLoadingState label="단어를 불러오는 중…" />}
    {listApi.error && !data && <ApiErrorState error={listApi.error} onRetry={listApi.retry} />}

    {data && total === 0 && <div className="vocab-empty" role="status">
      <Boo className="vocab-empty__boo" />
      <b>{wrongOnly ? '틀렸던 단어가 아직 없어요' : '아직 모인 단어가 없어요'}</b>
      <p>{wrongOnly ? '단어 테스트에서 틀린 단어가 여기에 모여요.' : '수업과 교정에서 만난 단어가 여기에 모여요.'}</p>
      {wrongOnly && <button type="button" className="btn-ghost" onClick={() => onFilterChange('all')}>전체 보기</button>}
    </div>}

    {data && total > 0 && <>
      {!wrongOnly && <div className="vocab-banner">
        <span className="vocab-banner__circle" aria-hidden="true" />
        <div className="vocab-banner__copy">
          <p className="vocab-banner__eyebrow">TODAY'S WORD</p>
          <h2>오늘 단어 외워볼까요?</h2>
          <p>수업과 교정에서 만난 단어로 짧은 테스트를 볼 수 있어요.</p>
          <button type="button" className="vocab-banner__cta" onClick={() => onOpenTest(week)}>단어 테스트 보러가기<ArrowRightIcon /></button>
        </div>
        <div className="vocab-banner__art" aria-hidden="true"><Bubble text={todayApi.data?.word ?? 'Olá!'} /><Boo className="vocab-banner__boo" /></div>
      </div>}

      <div className="vocab-tabs">
        <div className="vocab-tabs__list" role="group" aria-label="주차 선택">
          <button type="button" className={`vocab-tab${week === null ? ' is-active' : ''}`} aria-pressed={week === null} onClick={() => setWeek(null)}>전체 <span>{total}</span></button>
          {weeks.map((item) => <button key={item.week} type="button" className={`vocab-tab${week === item.week ? ' is-active' : ''}`} aria-pressed={week === item.week} onClick={() => setWeek(item.week)}>{item.week}주차 <span>{item.count}</span></button>)}
        </div>
        <span className="vocab-tabs__sort">{wrongOnly ? '정렬 · 최근 틀린 순' : '정렬 · 단어장 순서'}</span>
      </div>

      <ul className="vocab-grid">
        {words.map((word) => {
          const isToday = word.id === todayId;
          const loading = audio.loadingId === word.id;
          return <li key={word.id} className={`vocab-word${isToday ? ' is-today' : ''}`}>
            <div className="vocab-word__top"><span className="vocab-word__week">{word.week}주차</span>{isToday && <span className="vocab-word__today">오늘</span>}</div>
            <p className="vocab-word__word" lang="pt">{word.word}</p>
            <p className="vocab-word__meaning"><b>{word.meaning}</b><span>{word.pos}</span></p>
            {wrongOnly && <span className="vocab-pill vocab-pill--wrong">{myAnswerLabel(word.myAnswer)}</span>}
            <div className="vocab-word__foot"><button type="button" className="vocab-listen" disabled={loading} aria-busy={loading} onClick={() => void audio.play(word)} aria-label={`${word.word} 단어 듣기`}><SpeakerIcon />{loading ? '불러오는 중…' : '단어 듣기'}</button></div>
          </li>;
        })}
      </ul>
    </>}
  </section>;
}
