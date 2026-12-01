import { useEffect, useState } from 'react';
import { ApiErrorState, ApiLoadingState, useApi } from '../../../api/useApi';
import { SKIPPED_ANSWER, getVocabulary, todayString } from '../../../api/vocabulary';
import { ArrowRightIcon, Boo, SpeakerIcon, speakWord } from './VocabularyParts';

type Props = {
  courseId: number;
  /** 'wrong'이면 틀렸던 단어만 보여 줍니다. */
  filter: 'all' | 'wrong';
  onOpenTest: () => void;
  onFilterChange: (filter: 'all' | 'wrong') => void;
  onToast: (message: string) => void;
};

export function Vocabulary({ courseId, filter, onOpenTest, onFilterChange, onToast }: Props) {
  const wrongOnly = filter === 'wrong';
  const [week, setWeek] = useState<number | null>(null);
  const vocabApi = useApi(() => getVocabulary(courseId, { week: week ?? undefined, wrongOnly }), [courseId, week, wrongOnly]);
  useEffect(() => { setWeek(null); }, [courseId, wrongOnly]);
  const data = vocabApi.data;
  const today = todayString();
  const total = data?.weeks.reduce((sum, item) => sum + item.count, 0) ?? 0;
  const hasAnyWords = total > 0;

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

    {!data && vocabApi.loading && <ApiLoadingState label="단어를 불러오는 중…" />}
    {vocabApi.error && !data && <ApiErrorState error={vocabApi.error} onRetry={vocabApi.retry} />}

    {data && !hasAnyWords && <div className="vocab-empty" role="status">
      <Boo className="vocab-empty__boo" />
      <b>{wrongOnly ? '틀렸던 단어가 아직 없어요' : '아직 모인 단어가 없어요'}</b>
      <p>{wrongOnly ? '단어 테스트에서 틀린 단어가 여기에 모여요.' : '수업과 교정에서 만난 단어가 여기에 모여요.'}</p>
      {wrongOnly && <button type="button" className="btn-ghost" onClick={() => onFilterChange('all')}>전체 보기</button>}
    </div>}

    {data && hasAnyWords && <>
      {!wrongOnly && <div className="vocab-banner">
        <span className="vocab-banner__circle" aria-hidden="true" />
        <div className="vocab-banner__copy">
          <p className="vocab-banner__eyebrow">TODAY'S WORD</p>
          <h2>오늘 단어 외워볼까요?</h2>
          <p>수업과 교정에서 만난 단어로 짧은 테스트를 볼 수 있어요.</p>
          <button type="button" className="vocab-banner__cta" onClick={onOpenTest}>단어 테스트 보러가기<ArrowRightIcon /></button>
        </div>
        <div className="vocab-banner__art" aria-hidden="true"><span className="vocab-bubble">Olá!</span><Boo className="vocab-banner__boo" /></div>
      </div>}

      <div className="vocab-tabs">
        <div className="vocab-tabs__list" role="group" aria-label="주차 선택">
          <button type="button" className={`vocab-tab${week === null ? ' is-active' : ''}`} aria-pressed={week === null} onClick={() => setWeek(null)}>전체 <span>{total}</span></button>
          {data.weeks.map((item) => <button key={item.week} type="button" className={`vocab-tab${week === item.week ? ' is-active' : ''}`} aria-pressed={week === item.week} onClick={() => setWeek(item.week)}>{item.week}주차 <span>{item.count}</span></button>)}
        </div>
        <span className="vocab-tabs__sort">정렬 · 최근 추가순</span>
      </div>

      <ul className="vocab-grid">
        {data.words.map((word) => {
          const isToday = word.addedAt === today;
          const wrongAnswer = wrongOnly ? word.lastWrongAnswer : null;
          return <li key={word.wordId} className={`vocab-word${isToday ? ' is-today' : ''}`}>
            <div className="vocab-word__top"><span className="vocab-word__week">{word.week}주차</span>{isToday && <span className="vocab-word__today">오늘</span>}</div>
            <p className="vocab-word__word" lang="pt">{word.word}</p>
            <p className="vocab-word__meaning"><b>{word.meaning}</b><span>{word.pos}</span></p>
            {wrongAnswer && <span className="vocab-pill vocab-pill--wrong">{wrongAnswer === SKIPPED_ANSWER ? '내 답: 건너뜀' : `내 답: ${wrongAnswer}`}</span>}
            <div className="vocab-word__foot"><button type="button" className="vocab-listen" onClick={() => speakWord(word.word, onToast)} aria-label={`${word.word} 단어 듣기`}><SpeakerIcon />단어 듣기</button></div>
          </li>;
        })}
      </ul>
    </>}
  </section>;
}
