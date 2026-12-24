import { memo } from 'react';
import { renderTextWithMath } from '@politost/content-core';
import { useMathTrusted } from '../context/MathTrustContext';
import { glueMathPunctuation } from '../lib/mathGlue';
import { printFormulaHtml, usePrintMathml } from '../print/formulaMode';

/** A figure caption or the name of a formula: text that can hold formulas in dollars, and no other markup. */
export const MathText = memo(function MathText({ text, print = false }: { text: string; print?: boolean }) {
  const mathTrusted = useMathTrusted();
  const mathml = usePrintMathml();
  // Every formula opens with a dollar or a backslash, and most of these texts have none.
  if (!/[$\\]/.test(text)) return text;
  const html = renderTextWithMath(text, { mathTrusted });
  return <span dangerouslySetInnerHTML={{ __html: glueMathPunctuation(print ? printFormulaHtml(html, mathml) : html) }} />;
});
