import { Tooltip } from 'antd';
import { UnfoldVertical } from 'lucide-react';
import { useFoldSetting } from '../context/FoldContext';

/**
 * The "Dimostrazioni e svolgimenti" setting, next to the theme toggle: pressed is "Aperti", so proofs
 * and worked solutions open with each section; released is "Chiusi", the default.
 */
export function FoldToggle() {
  const { foldsOpen, setFoldsOpen } = useFoldSetting();

  return (
    <Tooltip title={`Dimostrazioni e svolgimenti: ${foldsOpen ? 'Aperti' : 'Chiusi'}`}>
      <button
        type="button"
        className="sb-icon-btn fold-toggle"
        onClick={() => setFoldsOpen(!foldsOpen)}
        aria-label="Dimostrazioni e svolgimenti aperti"
        aria-pressed={foldsOpen}
      >
        <UnfoldVertical size={20} strokeWidth={1.75} aria-hidden />
      </button>
    </Tooltip>
  );
}
