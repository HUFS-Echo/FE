import { USE_MOCK } from '../../../api/client';
import { DEMO_REFERENCE_DATE } from '../../../api/mockDate';

/**
 * 주차가 지났는지·아직인지 비교할 기준 날짜(`YYYY-MM-DD`).
 * 목 모드는 고정된 데모 시계를, 실제 서버 연동에서는 오늘 날짜를 씁니다.
 * `toISOString()`은 UTC로 바꿔서 하루가 밀릴 수 있어 직접 지역 날짜로 만듭니다.
 */
export function referenceDate(): string {
  if (USE_MOCK) return DEMO_REFERENCE_DATE;
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function displayDateRange(start: string, end: string): string {
  const shortDate = (value: string) => {
    const date = new Date(`${value}T00:00:00`);
    if (Number.isNaN(date.getTime())) return value;
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${month}.${day}`;
  };
  return `${shortDate(start)}–${shortDate(end)}`;
}
