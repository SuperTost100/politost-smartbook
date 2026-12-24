import { useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent, MouseEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Popover } from 'antd';
import { textWithMathToPlain } from '@politost/content-core';
import type { FormulaRef as FormulaRefData } from '../../types/smartbook';
import { formulaHtml } from '../../lib/formulaHtmlCache';
import { useMathTrusted } from '../../context/MathTrustContext';
import { MathText } from '../MathText';
import { formulaSheetPath } from '../../lib/sectionRoutes';
import { useScrollableMath } from '../../hooks/useScrollableMath';

interface FormulaRefProps {
  formulaId: string;
  formulas: Map<string, FormulaRefData>;
}

/**
 * Inline reference "(2.1)" that previews the formula on hover, focus or tap.
 * From the keyboard, Enter on the chip moves focus into the popup: to the formula when it scrolls, or to
 * "Apri nel formulario". Tab goes through them and back to the chip, and Escape goes back at once.
 */
export function FormulaRef({ formulaId, formulas }: FormulaRefProps) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { bookId } = useParams<{ bookId: string }>();
  const chipRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  // Set while focus moves from the chip into the popup, so the focus trigger's blur does not close it.
  const enteringPopup = useRef(false);
  const formula = formulas.get(formulaId);

  if (!formula) return <span className="formula-missing">({formulaId})</span>;

  const onOpenChange = (next: boolean) => {
    if (!next && (enteringPopup.current || popupRef.current?.contains(document.activeElement))) return;
    setOpen(next);
  };

  const onChipClick = () => {
    const first = tabStops(popupRef.current)[0];
    if (!open || !first) {
      setOpen(true);
      return;
    }
    enteringPopup.current = true;
    first.focus();
    enteringPopup.current = false;
  };

  const onPopupKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape' && e.key !== 'Tab') return;
    e.preventDefault();
    const stops = tabStops(popupRef.current);
    const next = stops[stops.indexOf(e.target as HTMLElement) + (e.shiftKey ? -1 : 1)];
    if (e.key === 'Tab' && next) {
      next.focus();
      return;
    }
    setOpen(false);
    chipRef.current?.focus();
  };

  // Always pass content: antd never opens a popover whose content is empty, so hover and focus did nothing.
  // The popup itself renders only once opened, so KaTeX still runs on demand.
  const content = (
    <FormulaPreview
      formula={formula}
      bookId={bookId}
      popupRef={popupRef}
      onKeyDown={onPopupKeyDown}
      onBlur={(e) => {
        if (e.relatedTarget !== chipRef.current && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      // A press on the card would take the focus away, and losing it closes the popover under the finger.
      onMouseDown={(e) => {
        const focused = document.activeElement;
        if (focused === chipRef.current || e.currentTarget.contains(focused)) e.preventDefault();
      }}
      onOpen={(href) => navigate(href)}
    />
  );

  return (
    <Popover
      content={content}
      trigger={['hover', 'focus']}
      open={open}
      onOpenChange={onOpenChange}
      arrow={false}
      placement="bottom"
      rootClassName="sb-fref-popover"
      mouseEnterDelay={0.1}
    >
      <button ref={chipRef} type="button" className="sb-fref-chip" aria-expanded={open} onClick={onChipClick}>
        ({formula.id})
      </button>
    </Popover>
  );
}

/** What Tab stops at in the popup: a formula that scrolls, and "Apri nel formulario". */
function tabStops(popup: HTMLElement | null): HTMLElement[] {
  return popup ? [...popup.querySelectorAll<HTMLElement>('[data-wide], button')] : [];
}

interface FormulaPreviewProps {
  formula: FormulaRefData;
  bookId?: string;
  popupRef: React.RefObject<HTMLDivElement | null>;
  onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void;
  onBlur: (e: FocusEvent<HTMLDivElement>) => void;
  onMouseDown: (e: MouseEvent<HTMLDivElement>) => void;
  onOpen: (href: string) => void;
}

function FormulaPreview({ formula, bookId, popupRef, onKeyDown, onBlur, onMouseDown, onOpen }: FormulaPreviewProps) {
  const mathTrusted = useMathTrusted();
  useScrollableMath(popupRef, true);
  return (
    <div ref={popupRef} className="sb-fref-pop" onKeyDown={onKeyDown} onBlur={onBlur} onMouseDown={onMouseDown}>
      <div className="sb-fref-pop-head">
        <b>({formula.id})</b>
        <span><MathText text={formula.label} /></span>
      </div>
      <div
        className="sb-fref-pop-math"
        data-formula-id={formula.id}
        data-formula-label={textWithMathToPlain(formula.label)}
        dangerouslySetInnerHTML={{ __html: formulaHtml(formula.latex, mathTrusted) }}
      />
      {bookId && (
        <div className="sb-fref-pop-foot">
          <button
            type="button"
            className="sb-btn sb-btn-ghost sb-btn-sm"
            // A tap would move focus off the chip, and the focus trigger would close the popover before the click.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onOpen(formulaSheetPath(bookId, formula.id))}
          >
            Apri nel formulario
          </button>
        </div>
      )}
    </div>
  );
}
