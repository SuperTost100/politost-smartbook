const TRACE_TYPES = new Set(['scatter', 'bar', 'histogram', 'pie', 'box']);

/** The reader ships Plotly's cartesian build, which has no WebGL traces; scattergl takes scatter's data as is. */
const TRACE_ALIASES: Record<string, string> = { scattergl: 'scatter' };

const ALLOWED_KEYS = new Set([
  'type', 'mode', 'name', 'x', 'y', 'text', 'textposition', 'textfont', 'marker',
  'hovertemplate', 'hoverinfo', 'orientation', 'opacity',
  'title', 'xaxis', 'yaxis', 'shapes', 'annotations', 'showlegend',
  'plot_bgcolor', 'paper_bgcolor', 'margin', 'height', 'width', 'autosize', 'legend',
  'font', 'size', 'color', 'family', 'style', 'range', 'tickfont', 'tickvals', 'ticktext',
  'gridcolor', 'dtick', 'x0', 'x1', 'y0', 'y1', 'fillcolor', 'line', 'width', 'symbol',
  'showarrow', 'l', 'r', 't', 'b',
]);

/** An axis id Plotly accepts as `scaleanchor`: x, y, x2, y2 and so on. */
const AXIS_ID = /^[xy](?:[2-9]|[1-9]\d+)?$/;

/**
 * Equal axis scales, so a circle draws round: `scaleanchor` only as an axis id and `scaleratio` only
 * as a positive finite number. These two keys are read on axes only, not anywhere in the config.
 */
function axisScale(axis: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!isPlainObject(axis)) return out;
  if (typeof axis.scaleanchor === 'string' && AXIS_ID.test(axis.scaleanchor)) out.scaleanchor = axis.scaleanchor;
  if (typeof axis.scaleratio === 'number' && Number.isFinite(axis.scaleratio) && axis.scaleratio > 0) {
    out.scaleratio = axis.scaleratio;
  }
  return out;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isPlainData(value: unknown): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return true;
  }
  if (Array.isArray(value)) return value.every(isPlainData);
  if (!isPlainObject(value)) return false;
  return Object.values(value).every(isPlainData);
}

function stripHtml(value: string): string {
  return value.replace(/<[^>]*>/g, '');
}

function sanitizeNode(value: unknown): unknown {
  if (typeof value === 'string') return stripHtml(value);
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) return value;
  if (Array.isArray(value)) {
    return value.filter(isPlainData).map(sanitizeNode);
  }
  if (!isPlainObject(value)) return undefined;
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (!ALLOWED_KEYS.has(key) || !isPlainData(child)) continue;
    out[key] = sanitizeNode(child);
  }
  return out;
}

export function sanitizePlotlyConfig(
  data: unknown,
  layout: unknown,
): { data: object[]; layout: Record<string, unknown> } | null {
  if (!Array.isArray(data) || data.length === 0) return null;
  const traces: object[] = [];
  for (const trace of data) {
    if (!isPlainObject(trace)) return null;
    const authored = typeof trace.type === 'string' ? trace.type : 'scatter';
    const type = TRACE_ALIASES[authored] ?? authored;
    if (!TRACE_TYPES.has(type)) return null;
    const cleaned = sanitizeNode({ ...trace, type });
    if (!isPlainObject(cleaned)) return null;
    traces.push(cleaned);
  }
  if (layout == null) return { data: traces, layout: {} };
  if (!isPlainData(layout)) return null;
  const cleanedLayout = sanitizeNode(layout);
  if (!isPlainObject(cleanedLayout)) return null;
  for (const key of ['xaxis', 'yaxis']) {
    const axis = cleanedLayout[key];
    if (isPlainObject(axis) && isPlainObject(layout)) Object.assign(axis, axisScale(layout[key]));
  }
  return { data: traces, layout: cleanedLayout };
}

export interface FunctionGraph {
  functions: { fn: string; label?: string }[];
  xDomain: [number, number];
  yDomain?: [number, number];
  xLabel?: string;
  yLabel?: string;
}

/**
 * Two different finite numbers. The validator only warns when the first is the larger, and
 * Plotly then draws the axis reversed, so that order stays as the author wrote it.
 */
function asRange(value: unknown): [number, number] | undefined {
  if (!Array.isArray(value) || value.length !== 2) return undefined;
  const [from, to] = value;
  return typeof from === 'number' && typeof to === 'number' && Number.isFinite(from) && Number.isFinite(to) && from !== to
    ? [from, to]
    : undefined;
}

/**
 * A `function` graph's config, or null when it can't be drawn. The validator only warns about a
 * missing function or `xDomain`, so imported books can still contain such a graph.
 */
export function functionGraphConfig(config: unknown): FunctionGraph | null {
  if (!isPlainObject(config)) return null;
  const xDomain = asRange(config.xDomain);
  const fns = config.functions;
  if (!xDomain || !Array.isArray(fns)) return null;
  const functions: FunctionGraph['functions'] = [];
  // A blank or malformed entry draws no line, as before, and the others still do.
  for (const f of fns) {
    if (!isPlainObject(f) || typeof f.fn !== 'string' || !f.fn.trim()) continue;
    functions.push({ fn: f.fn, label: typeof f.label === 'string' ? f.label : undefined });
  }
  if (functions.length === 0) return null;
  const label = (value: unknown) => (typeof value === 'string' ? value : undefined);
  return { functions, xDomain, yDomain: asRange(config.yDomain), xLabel: label(config.xLabel), yLabel: label(config.yLabel) };
}
