import { MathText } from './MathText';

interface SmartbookFigureProps {
  src: string;
  alt: string;
  caption?: string;
  resolveAsset?: (src: string) => string | undefined;
  decoding?: 'sync' | 'async';
}

export function SmartbookFigure({ src, alt, caption, resolveAsset, decoding = 'async' }: SmartbookFigureProps) {
  const url = resolveAsset?.(src);

  if (!url) {
    return (
      <figure className="smartbook-figure smartbook-figure-missing">
        <div className="smartbook-figure-placeholder" role="img" aria-label={alt}>
          Immagine non trovata: {src}
        </div>
        {caption && <figcaption><MathText text={caption} print /></figcaption>}
      </figure>
    );
  }

  return (
    <figure className="smartbook-figure">
      <img src={url} alt={alt} loading="eager" decoding={decoding} />
      {caption && <figcaption><MathText text={caption} print /></figcaption>}
    </figure>
  );
}
