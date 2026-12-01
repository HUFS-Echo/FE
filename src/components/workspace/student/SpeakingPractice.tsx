import { useEffect, useRef, useState } from 'react';
import { buildPracticeSummary, fetchQuestionAudio, getPracticeSet, practiceWeekLabel, submitPracticeSet } from '../../../api/practiceSets';
import { PracticeLoading, PracticeOpenError } from './PracticeOpenState';
import type { PracticeSummary as ApiPracticeSummary, Question, SubmitResponse } from '../../../api/types';
import { ApiEmptyState, ApiErrorState, ApiLoadingState, useApi } from '../../../api/useApi';
import type { SummaryData } from './PracticeSummary';
import { ChoiceTag, NoAnswer, PracticeReview, buildReviewResult, collectWrongLines, type ReviewResult } from './PracticeReview';
import './WritingPractice.css';
import './SpeakingPractice.css';

type Props = { onBack: () => void; onComplete: (data: SummaryData) => void; onToast: (message: string) => void; setId?: number | string; /** 주차 목록 "복습하기"로 연 주차 복습 문제 */ reviewOpen?: { week?: number } | null };
type SpeakingQuestion = Question & { label: string; instruction: string; prompt: string; promptType: 'audio' | 'boo' | 'sentence'; responseType: 'text' | 'recording' | 'choice'; placeholder: string };
const DEFAULT_SET_ID = 3;
const WAVEFORM = [8, 14, 22, 14, 30, 17, 9, 22, 34, 21, 13, 25, 15, 8, 17, 28, 19, 10, 24, 14, 8, 17, 12, 7];
function formatTime(seconds: number) { return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`; }
export function mapSpeakingQuestion(question: Question, index: number): SpeakingQuestion { return mapQuestion(question, index); }
function mapQuestion(question: Question, index: number): SpeakingQuestion {
  const fallbackResponse: SpeakingQuestion['responseType'] = index === 2 || index === 3 ? 'recording' : question.choices?.length ? 'choice' : 'text';
  const promptType: SpeakingQuestion['promptType'] = question.promptType === 'audio' || question.promptType === 'boo' || question.promptType === 'sentence' ? question.promptType : question.audioUrl || index === 0 || index === 2 ? 'audio' : index === 3 ? 'sentence' : 'boo';
  return { ...question, label: question.typeLabel ?? `문항 ${index + 1}`, instruction: question.instruction ?? '질문에 알맞게 답하세요.', prompt: question.prompt ?? question.sentence, promptType, responseType: question.answerType === 'AUDIO' ? 'recording' : question.answerType === 'CHOICE' || question.choices?.length ? 'choice' : fallbackResponse, placeholder: question.answerType === 'AUDIO' || index === 2 || index === 3 ? '' : index === 0 ? '한국어로 짧게 적어 보세요' : '여기에 답을 적어 보세요' };
}
function toSummary(weekLabel: string, questions: SpeakingQuestion[], b6: SubmitResponse, b7: ApiPracticeSummary, answeredCount: number, attemptId: string): SummaryData {
  // "오늘 틀린 문제": 서버 교정을 그대로 쓰고, 교정이 없는 틀린 문항은 내 답 → 정답으로 덧붙입니다.
  const corrections = collectWrongLines(questions, b6, (result) => ({ original: result.myAnswer, corrected: result.answer }));
  return { subject: 'speaking', weekLabel, title: b7.title || 'Muito bem!', message: '회화 5문항을 풀고 예시 답안과 해설을 확인했어요.', stats: [{ label: '제출 문항', value: String(b6.summary.total), suffix: `/ ${b6.summary.total}` }, { label: '답변 완료', value: String(answeredCount), suffix: '문항' }, { label: '연습 시간', value: String(b6.summary.elapsedMinutes), suffix: '분' }], corrections, responseData: { results: b6.results, completion: b7 }, attemptId };
}

/** 제시문(듣기·말풍선·제시 문장): 풀 때와 해설 볼 때 같은 모양을 씁니다. */
export function SpeakingPrompt({ question, playing, onPlay }: { question: SpeakingQuestion; playing: boolean; onPlay: () => void }) {
  if (question.promptType === 'audio') return <article className="writing-flow__boo-prompt conversation-audio-prompt"><img src="/owls/boo-writing.png" alt="" aria-hidden="true" draggable={false} /><div className="conversation-audio-card"><span className="conversation-audio-card__label">에코의 음성 질문</span><div className="conversation-audio-card__controls"><button type="button" onClick={onPlay} disabled={playing} aria-label={`${question.prompt} 포르투갈어 음성 듣기`}><PlayIcon /> {playing ? '재생 중' : '질문 듣기'}</button><span>포르투갈어 음성</span></div><div className={`conversation-waveform${playing ? ' is-playing' : ''}`} aria-hidden="true">{WAVEFORM.map((height, waveIndex) => <i key={waveIndex} className={waveIndex < 11 ? 'is-active' : 'is-idle'} style={{ height: `${height}px`, animationDelay: `${(waveIndex % 7) * 0.08}s` }} />)}</div><span className="sr-only" lang="pt">{question.prompt}</span></div></article>;
  if (question.promptType === 'boo') return <article className="writing-flow__boo-prompt conversation-bubble-prompt"><img src="/owls/boo-writing.png" alt="" aria-hidden="true" draggable={false} /><div className="writing-flow__bubble"><span>에코</span><p lang="pt">{question.prompt}</p></div></article>;
  return <article className="writing-flow__reading-prompt conversation-sentence-prompt"><span>제시 문장</span><p lang="pt">{question.prompt}</p></article>;
}

type RecordingProps = { recording: boolean; seconds: number; recorded: boolean; onToggle: () => void };
type ReviewRecordingProps = { hasAudio: boolean; duration?: number; playing: boolean; onPlay: () => void };
type AnswerProps = { question: SpeakingQuestion; value: string; busy?: boolean; onChange?: (value: string) => void; record?: RecordingProps; review?: ReviewResult; reviewRecording?: ReviewRecordingProps };
/** 답안 영역. review가 있으면 같은 모양을 읽기 전용으로 보여 주고 정답·내 답을 표시합니다. */
export function SpeakingAnswer({ question, value, busy = false, onChange, record, review, reviewRecording }: AnswerProps) {
  if (question.responseType === 'choice') {
    if (review) return <fieldset className="writing-flow__answer writing-flow__answer--choices practice-review__readonly"><legend>응답 선택</legend><div className="writing-flow__choice-list">{question.choices?.map((option) => {
      const selected = value === option; const isAnswer = option === review.correctAnswer; const wrongPick = selected && !isAnswer;
      return <div key={option} className={`writing-flow__choice${selected ? ' is-selected' : ''}${isAnswer ? ' practice-review__choice is-correct' : wrongPick ? ' practice-review__choice is-wrong' : ''}`}><span className="writing-flow__radio" aria-hidden="true">{selected && <i />}</span><span lang="pt">{option}</span>{isAnswer && <ChoiceTag kind="correct" />}{wrongPick && <ChoiceTag kind="mine" />}</div>;
    })}</div>{!value && <NoAnswer />}</fieldset>;
    return <fieldset className="writing-flow__answer writing-flow__answer--choices" disabled={busy}><legend>응답 선택</legend><div className="writing-flow__choice-list">{question.choices?.map((option) => <button key={option} type="button" className={`writing-flow__choice${value === option ? ' is-selected' : ''}`} aria-pressed={value === option} onClick={() => onChange?.(option)}><span className="writing-flow__radio" aria-hidden="true">{value === option && <i />}</span><span lang="pt">{option}</span></button>)}</div></fieldset>;
  }
  if (question.responseType === 'recording') {
    if (review) {
      const hasAudio = Boolean(reviewRecording?.hasAudio);
      if (!hasAudio && !value.trim()) return <div className="writing-flow__answer conversation-recording practice-review__readonly"><span className="practice-review__answer-label">내 답변 녹음</span><NoAnswer /></div>;
      return <div className="writing-flow__answer conversation-recording practice-review__readonly"><span className="practice-review__answer-label">내 답변 녹음</span><div className="conversation-recording__controls">{hasAudio && <button type="button" onClick={reviewRecording?.onPlay} disabled={reviewRecording?.playing}><PlayIcon />{reviewRecording?.playing ? '재생 중' : '내 녹음 듣기'}</button>}{reviewRecording?.duration != null && <time>{formatTime(reviewRecording.duration)}</time>}</div>{value.trim() && <p className="practice-review__transcript"><span>받아쓰기</span><span lang="pt">{value}</span></p>}</div>;
    }
    return <div className="writing-flow__answer conversation-recording"><label>내 답변 녹음</label><div className="conversation-recording__controls"><button type="button" onClick={record?.onToggle} aria-pressed={record?.recording} disabled={busy}>{record?.recording ? <StopIcon /> : <RecordIcon />}{record?.recording ? '녹음 멈추기' : record?.recorded ? '다시 녹음' : '녹음 시작'}</button><time aria-live="polite">{formatTime(record?.seconds ?? 0)}</time>{record?.recorded && <span className="conversation-recording__status">녹음 완료 · 제출하면 채점돼요</span>}</div>{record?.recording && <div className="conversation-recording__wave" aria-hidden="true">{WAVEFORM.slice(0, 18).map((height, waveIndex) => <i key={waveIndex} style={{ height: `${height}px`, animationDelay: `${waveIndex * 0.04}s` }} />)}</div>}</div>;
  }
  if (review) return <div className="writing-flow__answer conversation-text-answer practice-review__readonly"><span className="practice-review__answer-label">내 답변</span>{value.trim() ? <textarea value={value} readOnly rows={Math.max(2, Math.ceil(value.length / 60))} aria-label="내 답변" className="practice-review__readonly-input" /> : <NoAnswer />}</div>;
  return <div className="writing-flow__answer conversation-text-answer"><label htmlFor="conversation-answer">내 답변</label><textarea id="conversation-answer" value={value} onChange={(event) => onChange?.(event.target.value)} placeholder={question.placeholder} autoComplete="off" autoCapitalize="sentences" spellCheck={false} rows={4} /></div>;
}

export function SpeakingPractice({ onBack, onComplete, onToast, setId = DEFAULT_SET_ID, reviewOpen = null }: Props) {
  // "복습하기"로 열면 주차 복습 문제(POST /api/lessons/{lessonId}/review), 아니면 주차·자유 연습 문제를 엽니다.
  const { data: set, loading, error, retry } = useApi(() => getPracticeSet(setId, 'speaking', reviewOpen ? { review: true, week: reviewOpen.week } : {}), [setId, Boolean(reviewOpen), reviewOpen?.week]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<string[]>([]);
  const [recorded, setRecorded] = useState<boolean[]>([]);
  const [audios, setAudios] = useState<Array<Blob | undefined>>([]);
  /** 문항별 녹음 길이(초). 해설 화면의 녹음 영역에 보여 줍니다. */
  const [durations, setDurations] = useState<Array<number | undefined>>([]);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  /** 지금 재생 중인 질문 음성(문항 id) 또는 내 녹음('rec-문항 순번') */
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<SubmitResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<Error | null>(null);
  const startedAt = useRef(Date.now());
  const playbackFallback = useRef<number | null>(null);
  const mediaRecorder = useRef<MediaRecorder | null>(null);
  const mediaStream = useRef<MediaStream | null>(null);
  const recordingStart = useRef(0);
  const audioChunks = useRef<Blob[]>([]);
  const audioPlayer = useRef<HTMLAudioElement | null>(null);
  const audioUrls = useRef(new Map<number, string>());
  const recordingUrls = useRef(new Map<number, string>());
  const questions = (set?.questions ?? []).map(mapQuestion);
  useEffect(() => { const refresh = () => retry(); window.addEventListener('hufs-demo-change', refresh); return () => window.removeEventListener('hufs-demo-change', refresh); }, [retry]);
  useEffect(() => { if (!recording) return; const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000); return () => window.clearInterval(timer); }, [recording]);
  useEffect(() => () => { audioPlayer.current?.pause(); audioUrls.current.forEach((url) => URL.revokeObjectURL(url)); audioUrls.current.clear(); recordingUrls.current.forEach((url) => URL.revokeObjectURL(url)); recordingUrls.current.clear(); if ('speechSynthesis' in window) window.speechSynthesis.cancel(); if (playbackFallback.current !== null) window.clearTimeout(playbackFallback.current); mediaRecorder.current?.stop(); mediaStream.current?.getTracks().forEach((track) => track.stop()); }, []);
  if (loading) return <PracticeLoading subjectLabel="회화" review={Boolean(reviewOpen)} />;
  if (error) return <PracticeOpenError error={error} onRetry={retry} onBack={onBack} />;
  if (!questions.length) return <ApiEmptyState message="아직 연습 문항이 없어요." />;
  const weekLabel = practiceWeekLabel(set);
  const review = submitted ?? set?.submitted ?? null;
  const total = questions.length;
  const question = questions[Math.min(index, total - 1)];
  const answer = answers[index] ?? '';
  const lastQuestion = index === total - 1;

  function setAnswer(value: string) { setAnswers((previous) => questions.map((_, answerIndex) => answerIndex === index ? value : previous[answerIndex] ?? '')); }
  function stopQuestionPlayback() { audioPlayer.current?.pause(); if (playbackFallback.current !== null) { window.clearTimeout(playbackFallback.current); playbackFallback.current = null; } setPlayingId(null); }
  /** 서버 음원(audioUrl)이 있으면 그것을 재생하고, 없거나 실패하면 브라우저 음성으로 읽어 줍니다. */
  async function playQuestion(item: SpeakingQuestion = question) {
    if (item.audioUrl) {
      try {
        stopQuestionPlayback(); setPlayingId(String(item.questionId));
        let url = audioUrls.current.get(item.questionId);
        if (!url) { url = await fetchQuestionAudio(item.audioUrl); audioUrls.current.set(item.questionId, url); }
        const player = new Audio(url); audioPlayer.current = player; player.onended = stopQuestionPlayback; player.onerror = stopQuestionPlayback;
        await player.play(); return;
      } catch { stopQuestionPlayback(); }
    }
    playSpeech(item);
  }
  function playSpeech(item: SpeakingQuestion) {
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') { onToast('이 브라우저에서는 음성 재생을 지원하지 않아요.'); return; }
    window.speechSynthesis.cancel(); stopQuestionPlayback(); const utterance = new SpeechSynthesisUtterance(item.prompt); utterance.lang = 'pt-PT'; utterance.rate = 0.88; utterance.onstart = () => setPlayingId(String(item.questionId)); utterance.onend = stopQuestionPlayback; utterance.onerror = () => { if (window.speechSynthesis.getVoices().length > 0) stopQuestionPlayback(); }; setPlayingId(String(item.questionId)); playbackFallback.current = window.setTimeout(stopQuestionPlayback, Math.max(2500, item.prompt.length * 100)); window.speechSynthesis.speak(utterance);
  }
  /** 해설 화면에서 내가 녹음한 답변을 다시 듣습니다(이번에 녹음한 파일이 있을 때만). */
  async function playRecording(recordedIndex: number) {
    const blob = audios[recordedIndex];
    if (!blob) return;
    stopQuestionPlayback(); if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    let url = recordingUrls.current.get(recordedIndex);
    if (!url) { url = URL.createObjectURL(blob); recordingUrls.current.set(recordedIndex, url); }
    const player = new Audio(url); audioPlayer.current = player; player.onended = stopQuestionPlayback; player.onerror = stopQuestionPlayback;
    setPlayingId(`rec-${recordedIndex}`);
    try { await player.play(); } catch { stopQuestionPlayback(); onToast('녹음을 재생하지 못했어요.'); }
  }
  function storeRecording(blob: Blob, recordedIndex: number, duration: number) {
    if (blob.size > 3 * 1024 * 1024) { onToast('녹음 파일은 3MB 이하만 보낼 수 있어요. 더 짧게 다시 녹음해 주세요.'); return; }
    setAudios((previous) => questions.map((_, audioIndex) => audioIndex === recordedIndex ? blob : previous[audioIndex]));
    setRecorded((previous) => questions.map((_, audioIndex) => audioIndex === recordedIndex ? true : previous[audioIndex] ?? false));
    setDurations((previous) => questions.map((_, audioIndex) => audioIndex === recordedIndex ? Math.round(duration) : previous[audioIndex]));
    const oldUrl = recordingUrls.current.get(recordedIndex); if (oldUrl) { URL.revokeObjectURL(oldUrl); recordingUrls.current.delete(recordedIndex); }
    onToast('녹음을 저장했어요.');
  }
  async function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { onToast('이 브라우저에서는 녹음을 지원하지 않아요.'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); mediaStream.current = stream; audioChunks.current = [];
      const recorder = new MediaRecorder(stream); mediaRecorder.current = recorder; recordingStart.current = Date.now(); setSeconds(0); setActionError(null);
      recorder.ondataavailable = (event) => { if (event.data.size) audioChunks.current.push(event.data); };
      recorder.onstop = () => { const duration = (Date.now() - recordingStart.current) / 1000; stream.getTracks().forEach((track) => track.stop()); mediaStream.current = null; mediaRecorder.current = null; if (duration < 1) { onToast('조금 더 길게 녹음해 주세요.'); return; } const blob = new Blob(audioChunks.current, { type: recorder.mimeType || 'audio/webm' }); storeRecording(blob, index, duration); };
      recorder.start(); setRecording(true);
    } catch { onToast('마이크에 접근할 수 없어요. 권한을 확인해 주세요.'); }
  }
  function stopRecording() { if (!recording) return; setRecording(false); mediaRecorder.current?.stop(); }
  function goToQuestion(nextIndex: number) { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); stopQuestionPlayback(); setSeconds(0); setIndex(Math.max(0, Math.min(total - 1, nextIndex))); setActionError(null); }
  function continuePractice() { if (recording || busy) return; const answered = question.responseType === 'recording' ? Boolean(recorded[index]) : Boolean(answer.trim()); if (!answered) { onToast(question.responseType === 'choice' ? '보기 중 하나를 선택해 주세요.' : question.responseType === 'recording' ? '먼저 답변을 녹음해 주세요.' : '답을 입력해 주세요.'); return; } if (lastQuestion) void submitPractice(); else goToQuestion(index + 1); }
  /** 마지막 문항에서 모든 답안(녹음 파일 포함)을 제출·채점합니다. 정답과 해설은 이 응답으로만 받을 수 있어요. */
  async function submitPractice() {
    if (busy || !set) return;
    setBusy(true); setActionError(null); const elapsedSeconds = Math.max(1, Math.round((Date.now() - startedAt.current) / 1000));
    try {
      setSubmitted(await submitPracticeSet(set, questions.map((item, questionIndex) => ({ questionId: item.questionId, ...(audios[questionIndex] ? { audio: audios[questionIndex] } : item.choices?.length ? { choice: answers[questionIndex] ?? '' } : { text: answers[questionIndex] ?? '' }) })), elapsedSeconds));
    } catch (reason) { setActionError(reason instanceof Error ? reason : new Error('연습 결과를 저장하지 못했어요.')); }
    finally { setBusy(false); }
  }
  function finishPractice() {
    if (!review) return;
    stopQuestionPlayback();
    const answeredCount = questions.filter((item, questionIndex) => item.responseType === 'recording' ? recorded[questionIndex] : answers[questionIndex]?.trim()).length || review.results.length;
    onComplete(toSummary(weekLabel, questions, review, buildPracticeSummary('speaking', review, set?.week ?? null), answeredCount, set?.attemptId ?? 'mock-speaking'));
  }
  if (review) return <PracticeReview subjectLabel="회화" weekLabel={weekLabel} summary={review.summary} onFinish={finishPractice} items={questions.map((item, questionIndex) => {
    const result = review.results.find((entry) => entry.questionId === item.questionId);
    const hasAudio = Boolean(audios[questionIndex]);
    // 녹음 문항은 받아쓰기(myAnswer)가 비어 있어도 녹음했으면 답한 것으로 봅니다.
    const reviewResult = buildReviewResult(item, result, review.corrections, item.responseType === 'recording' ? { answered: hasAudio || Boolean(result?.myAnswer.trim()) } : {});
    return { number: questionIndex + 1, total, label: item.label, instruction: item.instruction, prompt: <SpeakingPrompt question={item} playing={playingId === String(item.questionId)} onPlay={() => void playQuestion(item)} />, answer: <SpeakingAnswer question={item} value={result?.myAnswer ?? ''} review={reviewResult} reviewRecording={{ hasAudio, duration: durations[questionIndex], playing: playingId === `rec-${questionIndex}`, onPlay: () => void playRecording(questionIndex) }} />, result: reviewResult };
  })} />;
  return (
    <section className="writing-flow conversation-flow" aria-label="포르투갈어 회화 연습">
      <div className="writing-flow__top"><span>{weekLabel} <i aria-hidden="true">/</i> 회화</span><b aria-live="polite">{String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}</b></div>
      <div className="writing-flow__progress" role="progressbar" aria-label="회화 연습 진행" aria-valuemin={0} aria-valuemax={total} aria-valuenow={index + 1}>{questions.map((item, step) => <span key={item.questionId} className={step <= index ? 'is-complete' : ''} />)}</div>
      <header className="writing-flow__heading" key={question.questionId}><h1>{question.label}</h1><p>{question.instruction}</p></header>
      <SpeakingPrompt question={question} playing={playingId === String(question.questionId)} onPlay={() => void playQuestion()} />
      <SpeakingAnswer question={question} value={answer} busy={busy} onChange={setAnswer} record={{ recording, seconds, recorded: Boolean(recorded[index]), onToggle: recording ? stopRecording : () => void startRecording() }} />
      {actionError && <ApiErrorState error={actionError} onRetry={() => setActionError(null)} />}{busy && <ApiLoadingState label="결과를 저장하는 중…" />}
      <footer className="writing-flow__footer">{index === 0 ? <button type="button" className="writing-flow__button writing-flow__button--secondary" onClick={onBack} disabled={recording}><BackIcon /> 연습 선택</button> : <button type="button" className="writing-flow__button writing-flow__button--secondary" onClick={() => goToQuestion(index - 1)} disabled={recording}><BackIcon /> 이전 문항</button>}<button type="button" className="writing-flow__button writing-flow__button--primary" onClick={continuePractice} disabled={recording || busy}>{lastQuestion ? '제출하고 해설 보기' : '다음 문항'} <ArrowIcon /></button></footer>
    </section>
  );
}
function BackIcon() { return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8H4m3.5-3.5L4 8l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>; }
function ArrowIcon() { return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9m-3.5-3.5L12 8l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>; }
function PlayIcon() { return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2v9.6L12.4 8 5 3.2Z" fill="currentColor" /></svg>; }
function RecordIcon() { return <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="4.1" fill="currentColor" /></svg>; }
function StopIcon() { return <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="4.3" y="4.3" width="7.4" height="7.4" rx="1" fill="currentColor" /></svg>; }
