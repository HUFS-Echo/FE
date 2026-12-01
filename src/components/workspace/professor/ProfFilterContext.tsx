import { createContext, useContext, type Dispatch, type SetStateAction } from 'react';
export type ProfFilters={course:'grammar'|'writing'|'speaking';section:'01'|'02';week:number};
/** courseTitle: GET /prof/courses가 준 선택 과목 제목. 아직 못 받았으면 빈 문자열이에요. */
type Value={filters:ProfFilters;setFilters:Dispatch<SetStateAction<ProfFilters>>;courseTitle:string};
const Context=createContext<Value|null>(null);
export const ProfFilterProvider=Context.Provider;
export function useProfFilters(){const value=useContext(Context);if(!value)throw new Error('ProfFilterProvider is missing');return value;}
/** GET /prof/courses의 `current`가 오기 전까지만 쓰는 자리값. 학기와 무관하게 늘 유효한 1주차로 둡니다. */
export const defaultProfFilters:ProfFilters={course:'grammar',section:'01',week:1};
