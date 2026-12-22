import { useId } from 'react';
import { Tooltip } from 'antd';
import { UnfoldVertical } from 'lucide-react';
import { useFoldSetting } from '../context/FoldContext';
import { keepPlaceWhile } from '../lib/keepPlace';

/**
 * The "Dimostrazioni e svolgimenti" setting, next to the theme toggle: pressed is "Aperti", so proofs
 * and worked solutions open with each section; released is "Chiusi", the default. Where the index is a
 * drawer the header has no room for it next to the book's title, and FoldChoice in the drawer takes its place.
 */
export function FoldToggle() {
  const { foldsOpen, setFoldsOpen } = useFoldSetting();

  return (
    <Tooltip title={`Dimostrazioni e svolgimenti: ${foldsOpen ? 'Aperti' : 'Chiusi'}`}>
      <button
        type="button"
        className="sb-icon-btn fold-toggle"
        onClick={() => keepPlaceWhile(() => setFoldsOpen(!foldsOpen))}
        aria-label="Dimostrazioni e svolgimenti aperti"
        aria-pressed={foldsOpen}
      >
        <UnfoldVertical size={20} strokeWidth={1.75} aria-hidden />
      </button>
    </Tooltip>
  );
}

/** The same setting at the bottom of the index drawer. Changing it leaves the drawer open. */
export function FoldChoice() {
  const { foldsOpen, setFoldsOpen } = useFoldSetting();
  const id = useId();

  return (
    <div className="sb-fold-choice">
      <span id={id} className="sb-fold-choice-label">Dimostrazioni e svolgimenti</span>
      <div className="sb-tabs" role="radiogroup" aria-labelledby={id}>
        {[false, true].map((open) => (
          <label key={String(open)} className="sb-tab">
            <input
              type="radio"
              className="sb-sr"
              name={id}
              checked={foldsOpen === open}
              onChange={() => keepPlaceWhile(() => setFoldsOpen(open))}
            />
            {open ? 'Aperti' : 'Chiusi'}
          </label>
        ))}
      </div>
    </div>
  );
}
