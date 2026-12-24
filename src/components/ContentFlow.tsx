import { Fragment, memo, useId, useLayoutEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, Landmark, ListChecks, MessageSquareText, Pencil, Tag, TriangleAlert } from 'lucide-react';
import { textWithMathToPlain } from '@politost/content-core';
import type { FormulaRef } from '../types/smartbook';
import type { BoxBlock, BoxName, ContentBlock, InlineSegment } from '../lib/renderContent';
import { boxElementId, boxIsShort, boxTitleKey, boxTone, boxWord, labelRepeatsTitle } from '../lib/boxes';
import { cachedContentBlocks } from '../lib/contentBlocksCache';
import { renderNumberedFormulaHtml, type FormulaRenderVariant } from '../lib/formulaRender';
import { refLabel } from '../lib/chapterNav';
import { glueMathPunctuation } from '../lib/mathGlue';
import { useScrollableMath } from '../hooks/useScrollableMath';
import { printFormulaHtml, usePrintMathml, type PrintMathml } from '../print/formulaMode';
import { useMathTrusted } from '../context/MathTrustContext';
import { useFoldCommand } from '../context/FoldContext';
import { FormulaRef as FormulaRefChip } from './ds/FormulaRef';
import { Formula } from './ds/Formula';
import { Figure } from './ds/Figure';
import { SmartbookFigure } from './SmartbookFigure';

export type ContentFlowVariant = FormulaRenderVariant;

/**
 * How definitions, theorems and the other boxes look. `tinted` is chapter text: definitions and
 * theorems in a tinted box, the other kinds with a line beside them. `flat` draws every kind with
 * the line, for text inside a card (exercises, hints, solutions), where the format allows no boxes
 * but a file can still have them.
 */
export type BoxStyle = 'tinted' | 'flat';

interface ContentFlowProps {
  content: string;
  formulaIndex?: Map<string, FormulaRef>;
  resolveAsset?: (src: string) => string | undefined;
  /** The in-app address of an in-book link (refPath). Print links its own targets instead (linkPrintRefs). */
  refHref?: (ref: string) => string | undefined;
  variant?: ContentFlowVariant;
  boxStyle?: BoxStyle;
}

interface RenderContext {
  formulaIndex?: Map<string, FormulaRef>;
  resolveAsset?: (src: string) => string | undefined;
  refHref?: (ref: string) => string | undefined;
  variant: ContentFlowVariant;
  boxStyle: BoxStyle;
  /** The book's MathTrustContext, for the numbered formulas. */
  mathTrusted: boolean;
  /** Print only: the formulas as MathML in fast print (formulaMode.ts), null for KaTeX. */
  mathml: PrintMathml | null;
  /** Inside a box with a title: the title as boxTitleKey gives it, so a formula label repeating it is hidden. */
  boxTitle?: string;
}

function InlineFlow({ segments, ctx }: { segments: InlineSegment[]; ctx: RenderContext }) {
  const isPrint = ctx.variant === 'print';
  return (
    <>
      {segments.map((seg, i) => {
        switch (seg.type) {
          case 'text':
            return (
              <span
                key={i}
                className="content-flow-inline"
                dangerouslySetInnerHTML={{ __html: glueMathPunctuation(isPrint ? printFormulaHtml(seg.html, ctx.mathml) : seg.html) }}
              />
            );
          case 'strong':
            return <strong key={i}><InlineFlow segments={seg.children} ctx={ctx} /></strong>;
          case 'em':
            return <em key={i}><InlineFlow segments={seg.children} ctx={ctx} /></em>;
          case 'anchor':
            // In print only web addresses stay links: a PDF has nowhere to open a relative one.
            return seg.href && (!isPrint || /^https?:\/\//i.test(seg.href)) ? (
              <a key={i} href={seg.href} target="_blank" rel="noopener noreferrer">
                <InlineFlow segments={seg.children} ctx={ctx} />
              </a>
            ) : (
              <InlineFlow key={i} segments={seg.children} ctx={ctx} />
            );
          case 'hover': {
            if (!ctx.formulaIndex) return <Fragment key={i}>({seg.formulaId})</Fragment>;
            if (isPrint) {
              // linkPrintRefs adds the href once it knows which chapters the document prints.
              return ctx.formulaIndex.has(seg.formulaId) ? (
                <a key={i} className="formula-ref" data-print-ref={`formula/${seg.formulaId}`}>
                  ({seg.formulaId})
                </a>
              ) : (
                <span key={i} className="formula-missing">
                  ({seg.formulaId})
                </span>
              );
            }
            return <FormulaRefChip key={i} formulaId={seg.formulaId} formulas={ctx.formulaIndex} />;
          }
          case 'link': {
            if (isPrint) {
              return (
                <a key={i} className="smartbook-ref" data-print-ref={seg.ref}>
                  <InlineFlow segments={seg.children} ctx={ctx} />
                  <span className="smartbook-ref-target"> {refLabel(seg.ref)}</span>
                </a>
              );
            }
            const href = ctx.refHref?.(seg.ref);
            // Never replaces the history entry, so Back returns here also when the address is already the link's.
            return href ? (
              <Link key={i} to={href} replace={false} className="smartbook-ref">
                <InlineFlow segments={seg.children} ctx={ctx} />
              </Link>
            ) : (
              <InlineFlow key={i} segments={seg.children} ctx={ctx} />
            );
          }
        }
      })}
    </>
  );
}

/**
 * Each numbered formula's print HTML, kept while the book is loaded, so a part renders again without
 * KaTeX: with and without the label (left out inside a box whose title is that label), with and
 * without `mathTrusted`, so trusted HTML is never served where it was not asked for, and as KaTeX
 * or as MathML (fast print).
 */
const labelCaches = () => ({ labelled: new WeakMap<FormulaRef, string>(), unlabelled: new WeakMap<FormulaRef, string>() });
const numberedHtml = {
  katex: { trusted: labelCaches(), sanitized: labelCaches() },
  mathml: { trusted: labelCaches(), sanitized: labelCaches() },
};

function printedFormulaHtml(f: FormulaRef, ctx: RenderContext, label = true): string {
  const byTrust = ctx.mathml ? numberedHtml.mathml : numberedHtml.katex;
  const byLabel = ctx.mathTrusted ? byTrust.trusted : byTrust.sanitized;
  const cache = label ? byLabel.labelled : byLabel.unlabelled;
  let html = cache.get(f);
  if (html === undefined) {
    const formula = label ? f : { ...f, label: '' };
    const katex = renderNumberedFormulaHtml(formula, ctx.variant, { mathTrusted: ctx.mathTrusted });
    cache.set(f, (html = printFormulaHtml(katex, ctx.mathml)));
  }
  return html;
}

const BOX_ICONS: Record<BoxName, typeof Tag> = {
  definition: Tag,
  theorem: Landmark,
  proof: ListChecks,
  example: Pencil,
  mistake: TriangleAlert,
  remark: MessageSquareText,
};

/** "Teorema 1.2 · di Weierstrass": icon, word and number in the interface sans, then the name in italic serif. */
function BoxLabel({ Icon, word, id, title, labelId, ctx }: {
  Icon: typeof Tag;
  word: string;
  id?: string;
  title?: InlineSegment[];
  labelId?: string;
  ctx: RenderContext;
}) {
  // The spaces between the spans are text, so the accessible name reads "Teorema 1.2 di Weierstrass".
  return (
    <div className="sb-box-head" id={labelId}>
      <span className="sb-box-label">
        <Icon className="sb-box-icon" size={15} strokeWidth={1.75} aria-hidden />
        {word}
        {id && <> <span className="sb-box-num">{id}</span></>}
      </span>
      {title && title.length > 0 && (
        <>
          {' '}<span className="sb-box-sep" aria-hidden="true">·</span>{' '}
          <span className="sb-box-name"><InlineFlow segments={title} ctx={ctx} /></span>
        </>
      )}
    </div>
  );
}

/** The two parts the reader can fold: a proof and the worked solution of an example. */
const FOLD_WORDS = { proof: 'Dimostrazione', solution: 'Svolgimento' } as const;

/**
 * A proof, or the solution of an example, under its box. On screen it is a <details>: the browser
 * keeps it open or closed, so it needs no state, and find in page opens a closed one at a match. It
 * starts as the section's fold command says (useFoldCommand) and follows each new command. Print
 * has no control and every part open.
 */
function BoxFold({ fold, title, separator = false, blocks, ctx }: {
  fold: keyof typeof FOLD_WORDS;
  title?: InlineSegment[];
  /** A "·" before the title, as in the label of every other box. */
  separator?: boolean;
  blocks: ContentBlock[];
  ctx: RenderContext;
}) {
  const isPrint = ctx.variant === 'print';
  const { open, seq } = useFoldCommand();
  const ref = useRef<HTMLDetailsElement>(null);
  // `open` below sets a new fold; a new command also reaches the folds the reader toggled by hand.
  useLayoutEffect(() => {
    if (ref.current) ref.current.open = open;
  }, [open, seq]);
  const word = FOLD_WORDS[fold];
  const body = (
    <div className="sb-box-fold-body">
      <Blocks blocks={blocks} ctx={ctx} />
    </div>
  );
  if (isPrint) {
    const short = boxIsShort(blocks);
    return (
      <div className={`sb-box-fold${short ? ' is-short' : ''}`} data-fold={fold}>
        <BoxLabel Icon={ListChecks} word={word} title={title} ctx={ctx} />
        {body}
      </div>
    );
  }
  return (
    <details ref={ref} className="sb-box-fold" data-fold={fold} open={open}>
      <summary className="sb-box-fold-toggle">
        <ListChecks className="sb-box-icon" size={15} strokeWidth={1.75} aria-hidden />
        {/* One run of text, so a long title wraps under the word instead of in a column of its own. */}
        <span>
          <span className="sb-box-word">{word}</span>
          {title && title.length > 0 && (
            <>
              {separator && <> <span className="sb-box-sep" aria-hidden="true">·</span></>}
              {' '}<span className="sb-box-fold-qual"><InlineFlow segments={title} ctx={ctx} /></span>
            </>
          )}
        </span>
        {/* The state is announced with the summary; this only shows it. */}
        <span className="sb-box-fold-act" aria-hidden="true">
          <span className="sb-box-fold-act-open">Nascondi</span>
          <span className="sb-box-fold-act-closed">Mostra</span>
        </span>
        <ChevronDown className="sb-box-chev" size={16} strokeWidth={1.75} aria-hidden />
      </summary>
      {body}
    </details>
  );
}

/**
 * A definition, theorem, proof, example, typical mistake or remark. A group named by its label, so a
 * screen reader announces "Teorema 1.2 di Weierstrass" on entering it. The label is not a heading:
 * a paragraph can hold six definitions, which would crowd the headings list and skip levels where a
 * box sits right under the paragraph title.
 */
function BoxView({ block, ctx }: { block: BoxBlock; ctx: RenderContext }) {
  const labelId = useId();
  const titleKey = boxTitleKey(block.title);
  const inner = useMemo(() => ({ ...ctx, boxTitle: titleKey }), [ctx, titleKey]);
  const tone = boxTone(block);
  const tinted = ctx.boxStyle === 'tinted' && (tone === 'definition' || tone === 'theorem');
  const short = ctx.variant === 'print' && boxIsShort(block.blocks);
  const className = [
    'sb-box',
    tinted ? 'sb-box--tinted' : 'sb-box--line',
    ctx.boxStyle === 'flat' && 'sb-box--flat',
    (block.proof || block.solution) && 'has-fold',
  ].filter(Boolean).join(' ');
  // A proof on its own is a fold with nothing above it: its row names it, as under a theorem.
  if (block.box === 'proof' && ctx.variant !== 'print') {
    return (
      <div className={className} data-box={block.box} data-tone={tone}>
        <BoxFold fold="proof" title={block.title} separator blocks={block.blocks} ctx={inner} />
      </div>
    );
  }
  return (
    <div
      className={className}
      data-box={block.box}
      data-tone={tone}
      // Ids only in chapter text: the same number can come back in a card, which the format forbids anyway.
      id={ctx.boxStyle === 'tinted' ? boxElementId(block) : undefined}
      role="group"
      aria-labelledby={labelId}
    >
      <div className={`sb-box-main${short ? ' is-short' : ''}`}>
        <BoxLabel Icon={BOX_ICONS[block.box]} word={boxWord(block)} id={block.id} title={block.title} labelId={labelId} ctx={inner} />
        <div className="sb-box-body">
          <Blocks blocks={block.blocks} ctx={inner} />
        </div>
      </div>
      {block.proof && <BoxFold fold="proof" title={block.proof.title} blocks={block.proof.blocks} ctx={ctx} />}
      {block.solution && <BoxFold fold="solution" blocks={block.solution.blocks} ctx={inner} />}
    </div>
  );
}

function Blocks({ blocks, ctx }: { blocks: ContentBlock[]; ctx: RenderContext }) {
  return blocks.map((block, i) => <Fragment key={i}>{renderBlock(block, ctx)}</Fragment>);
}

function renderBlock(block: ContentBlock, ctx: RenderContext) {
  const isPrint = ctx.variant === 'print';

  switch (block.type) {
    case 'heading': {
      const Tag = block.level === 4 ? 'h4' : 'h3';
      return (
        <Tag className="content-subheading">
          <InlineFlow segments={block.segments} ctx={ctx} />
        </Tag>
      );
    }
    case 'p':
      return block.tight ? (
        <InlineFlow segments={block.segments} ctx={ctx} />
      ) : (
        <p className="content-paragraph">
          <InlineFlow segments={block.segments} ctx={ctx} />
        </p>
      );
    case 'math':
      return <div className="content-math" dangerouslySetInnerHTML={{ __html: isPrint ? printFormulaHtml(block.html, ctx.mathml) : block.html }} />;
    case 'list': {
      const items = block.items.map((item, j) => (
        <li key={j}>
          <Blocks blocks={item} ctx={ctx} />
        </li>
      ));
      return block.ordered ? (
        <ol className="content-list" start={block.start === 1 ? undefined : block.start}>{items}</ol>
      ) : (
        <ul className="content-list">{items}</ul>
      );
    }
    case 'quote':
      return (
        <blockquote className="content-quote">
          <Blocks blocks={block.blocks} ctx={ctx} />
        </blockquote>
      );
    case 'code':
      return (
        <pre className="content-code">
          <code>{block.text}</code>
        </pre>
      );
    case 'hr':
      return <hr className="content-rule" />;
    case 'formula': {
      const f = ctx.formulaIndex?.get(block.formulaId);
      if (!f) {
        return (
          <p className="formula-missing" data-formula-id={block.formulaId}>
            Formula ({block.formulaId}) non disponibile
          </p>
        );
      }
      const showLabel = !labelRepeatsTitle(f.label, ctx.boxTitle);
      if (!isPrint) return <Formula formula={f} showLabel={showLabel} />;
      return (
        <div
          className="numbered-formula"
          data-formula-id={f.id}
          data-formula-chapter={f.chapter}
          data-formula-label={textWithMathToPlain(f.label)}
          dangerouslySetInnerHTML={{ __html: printedFormulaHtml(f, ctx, showLabel) }}
        />
      );
    }
    case 'image':
      if (!isPrint) {
        return <Figure src={block.src} alt={block.alt} caption={block.caption} resolveAsset={ctx.resolveAsset} />;
      }
      return (
        <SmartbookFigure
          src={block.src}
          alt={block.alt}
          caption={block.caption}
          resolveAsset={ctx.resolveAsset}
          decoding="sync"
        />
      );
    case 'box':
      return <BoxView block={block} ctx={ctx} />;
  }
}

/**
 * Renders smartbook text with inline refs, links and block formulas. Memoized, because a chapter
 * re-renders whenever the active paragraph changes and its paragraphs' props stay the same.
 */
export const ContentFlow = memo(function ContentFlow({
  content,
  formulaIndex,
  resolveAsset,
  refHref,
  variant = 'screen',
  boxStyle = 'flat',
}: ContentFlowProps) {
  const mathTrusted = useMathTrusted();
  const printMathml = usePrintMathml();
  const mathml = variant === 'print' ? printMathml : null;
  const blocks = useMemo(() => cachedContentBlocks(content, mathTrusted), [content, mathTrusted]);
  // One object per set of props, so the boxes' own contexts (BoxView) stay the same between renders.
  const ctx = useMemo<RenderContext>(
    () => ({ formulaIndex, resolveAsset, refHref, variant, boxStyle, mathTrusted, mathml }),
    [formulaIndex, resolveAsset, refHref, variant, boxStyle, mathTrusted, mathml],
  );
  const rootRef = useRef<HTMLDivElement>(null);
  useScrollableMath(rootRef, variant !== 'print');

  return (
    <div ref={rootRef} className={`content-flow${variant === 'print' ? ' content-flow--print' : ' sb-prose'}`}>
      <Blocks blocks={blocks} ctx={ctx} />
    </div>
  );
});
