import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { Material } from '../../../api/types';
import { useProfessorLanguage } from './ProfessorLanguageContext';

type Props = {
  materials: Material[];
  selected: Material | null;
  disabled: boolean;
  onPick: (materialId: number) => void;
};

/** 강의자료 카드 + "변경" 버튼으로 여는 PDF 목록. 자료가 2개 이상일 때만 버튼이 보입니다. */
export function MaterialPicker({ materials, selected, disabled, onPick }: Props) {
  const { t, language } = useProfessorLanguage();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const canPick = materials.length > 1;

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => { if (!wrapRef.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, [open]);
  useEffect(() => { if (disabled || !canPick) setOpen(false); }, [disabled, canPick]);
  useEffect(() => { if (open) listRef.current?.focus(); }, [open]);

  const toggle = () => {
    if (open) { setOpen(false); return; }
    const index = materials.findIndex((material) => material.materialId === selected?.materialId);
    setActive(index < 0 ? 0 : index);
    setOpen(true);
  };
  const close = () => { setOpen(false); buttonRef.current?.focus(); };
  const choose = (material: Material) => { close(); onPick(material.materialId); };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') { event.preventDefault(); close(); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); setActive((index) => Math.min(index + 1, materials.length - 1)); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive((index) => Math.max(index - 1, 0)); }
    else if (event.key === 'Home') { event.preventDefault(); setActive(0); }
    else if (event.key === 'End') { event.preventDefault(); setActive(materials.length - 1); }
    else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); const material = materials[active]; if (material) choose(material); }
    else if (event.key === 'Tab') setOpen(false);
  };
  const meta = (material: Material) => {
    const pages = language === 'en' ? `${material.pageCount} pages` : `${material.pageCount}쪽`;
    if (material.usedScopeCount === undefined || material.usedScopeCount === null) return pages;
    const used = material.usedScopeCount > 0 ? (language === 'en' ? `Used in ${material.usedScopeCount} scope${material.usedScopeCount === 1 ? '' : 's'}` : `범위 ${material.usedScopeCount}개에서 사용`) : t('아직 사용하지 않음');
    return `${pages} · ${used}`;
  };
  const optionId = (index: number) => `${listId}-opt-${index}`;

  return <div className="pdf-file-wrap" ref={wrapRef}>
    <div className="pdf-file-card">
      <span className="pdf-icon">PDF</span>
      <span><b>{selected?.fileName ?? t('강의자료를 선택해 주세요.')}</b><small>{selected ? (language === 'en' ? `${selected.pageCount} pages · exercises are made from this PDF` : `${selected.pageCount}쪽 · 이 PDF로 문제를 만들어요`) : ''}</small></span>
      {canPick && <button ref={buttonRef} type="button" className={`pdf-file-change${open ? ' is-open' : ''}`} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined} aria-label={`${t('변경')}: ${t('강의자료 선택')}`} disabled={disabled} onClick={toggle}>{t('변경')}</button>}
    </div>
    {open && <div className="pdf-file-menu">
      <div className="pdf-file-menu__head"><b>{t('올라와 있는 강의자료')}</b><span>{language === 'en' ? `${materials.length}` : `${materials.length}개`}</span></div>
      <div ref={listRef} id={listId} className="pdf-file-menu__list" role="listbox" tabIndex={-1} aria-label={t('올라와 있는 강의자료')} aria-activedescendant={optionId(active)} onKeyDown={onKeyDown}>
        {materials.map((material, index) => {
          const isSelected = material.materialId === selected?.materialId;
          return <div key={material.materialId} id={optionId(index)} role="option" aria-selected={isSelected} className={`pdf-file-menu__option${isSelected ? ' is-selected' : ''}${index === active ? ' is-active' : ''}`} onMouseEnter={() => setActive(index)} onClick={() => choose(material)}>
            <span className="pdf-icon">PDF</span>
            <span><b>{material.fileName}</b><small>{meta(material)}</small></span>
            {isSelected && <i aria-hidden="true">✓</i>}
          </div>;
        })}
      </div>
      <p className="pdf-file-menu__note">{t('새 PDF는 아래 칸에 올리면 목록에 추가되고 바로 선택돼요.')}</p>
    </div>}
  </div>;
}
