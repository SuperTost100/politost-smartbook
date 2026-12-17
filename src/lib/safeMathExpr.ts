/** Evaluate the function expressions of graphs without `new Function` or `eval`. */

const MATH_FNS: Record<string, (...args: number[]) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  atan2: Math.atan2,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  sqrt: Math.sqrt,
  abs: Math.abs,
  log: Math.log,
  log2: Math.log2,
  log10: Math.log10,
  exp: Math.exp,
  ceil: Math.ceil,
  floor: Math.floor,
  round: Math.round,
  max: Math.max,
  min: Math.min,
  sign: Math.sign,
  pow: Math.pow,
};

type Tok =
  | { k: 'num'; v: number }
  | { k: 'id'; v: string }
  | { k: 'op'; v: string }
  | { k: 'eof' };

function tokenize(input: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < input.length) {
    const c = input[i];
    if (c === ' ' || c === '\t' || c === '\n') {
      i += 1;
      continue;
    }
    if (c === '*' && input[i + 1] === '*') {
      out.push({ k: 'op', v: '**' });
      i += 2;
      continue;
    }
    if ('+-*/(),.'.includes(c)) {
      out.push({ k: 'op', v: c });
      i += 1;
      continue;
    }
    if ((c >= '0' && c <= '9') || (c === '.' && input[i + 1] >= '0' && input[i + 1] <= '9')) {
      const m = /^\d*\.?\d+(?:[eE][+-]?\d+)?/.exec(input.slice(i));
      if (!m) throw new Error('Numero non valido');
      out.push({ k: 'num', v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || c === '_') {
      const m = /^[A-Za-z_]\w*/.exec(input.slice(i));
      if (!m) throw new Error('Identificatore non valido');
      out.push({ k: 'id', v: m[0] });
      i += m[0].length;
      continue;
    }
    throw new Error('Caratteri non consentiti');
  }
  out.push({ k: 'eof' });
  return out;
}

/**
 * Stops at a value that is not a number, such as `sqrt(-1)`. JavaScript turns `NaN ** 0` and
 * `Math.pow(NaN, 0)` into 1, which would draw a point where the function has none.
 */
function defined(value: number): number {
  if (Number.isNaN(value)) throw new Error('Valore non definito');
  return value;
}

/** `sin(x)` works as well as `Math.sin(x)`. */
function parseArithmetic(input: string, scope: Record<string, number>): number {
  const tokens = tokenize(input);
  let i = 0;
  const peek = () => tokens[i];
  const eat = () => tokens[i++];

  function parseExpr(): number {
    let left = parseTerm();
    for (;;) {
      const tok = peek();
      if (tok.k !== 'op' || (tok.v !== '+' && tok.v !== '-')) break;
      eat();
      const right = parseTerm();
      left = tok.v === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseUnary();
    for (;;) {
      const tok = peek();
      if (tok.k !== 'op' || (tok.v !== '*' && tok.v !== '/')) break;
      eat();
      const right = parseUnary();
      left = tok.v === '*' ? left * right : left / right;
    }
    return left;
  }

  /** A sign applies to the whole power: `-x^2` is `-(x^2)`, as in maths and Python. */
  function parseUnary(): number {
    const tok = peek();
    if (tok.k === 'op' && (tok.v === '-' || tok.v === '+')) {
      eat();
      const value = parseUnary();
      return tok.v === '-' ? -value : value;
    }
    return parsePower();
  }

  /** Right-associative, and the exponent may carry a sign: `2^-x`, `2^3^2` is `2^9`. */
  function parsePower(): number {
    const base = parsePrimary();
    const tok = peek();
    if (tok.k === 'op' && tok.v === '**') {
      eat();
      return defined(base) ** defined(parseUnary());
    }
    return base;
  }

  function parsePrimary(): number {
    const tok = eat();
    if (tok.k === 'num') return tok.v;
    if (tok.k === 'op' && tok.v === '(') {
      const value = parseExpr();
      const close = peek();
      if (close.k !== 'op' || close.v !== ')') throw new Error('Parentesi mancante');
      eat();
      return value;
    }
    if (tok.k === 'id') return parseIdent(tok.v);
    throw new Error('Espressione non valida');
  }

  function parseIdent(name: string): number {
    if (name === 'Math') return parseMath();
    if (Object.prototype.hasOwnProperty.call(scope, name)) return scope[name];
    if (Object.prototype.hasOwnProperty.call(MATH_FNS, name)) return callFn(MATH_FNS[name]);
    throw new Error(`Identificatore non consentito: ${name}`);
  }

  function parseMath(): number {
    const dot = peek();
    if (dot.k !== 'op' || dot.v !== '.') throw new Error('Identificatore non consentito: Math');
    eat();
    const member = eat();
    if (member.k !== 'id') throw new Error('Identificatore non consentito: Math');
    if (member.v === 'PI') return Math.PI;
    if (member.v === 'E') return Math.E;
    // Own keys only: `Math.toString` or `Math.constructor` would reach what every object inherits.
    if (!Object.prototype.hasOwnProperty.call(MATH_FNS, member.v)) throw new Error(`Identificatore non consentito: Math.${member.v}`);
    return callFn(MATH_FNS[member.v]);
  }

  function callFn(fn: (...args: number[]) => number): number {
    const open = peek();
    if (open.k !== 'op' || open.v !== '(') throw new Error('Chiamata non valida');
    eat();
    const args: number[] = [];
    const maybeClose = peek();
    if (!(maybeClose.k === 'op' && maybeClose.v === ')')) {
      args.push(parseExpr());
      for (;;) {
        const comma = peek();
        if (comma.k !== 'op' || comma.v !== ',') break;
        eat();
        args.push(parseExpr());
      }
    }
    const close = peek();
    if (close.k !== 'op' || close.v !== ')') throw new Error('Parentesi mancante');
    eat();
    const result: unknown = fn(...args.map(defined));
    if (typeof result !== 'number') throw new Error('Valore non numerico');
    return result;
  }

  const value = parseExpr();
  if (peek().k !== 'eof') throw new Error('Espressione non valida');
  return value;
}

/**
 * A graph function of x as authors write it: `sin(x)`, `x^2 + 1`, `exp(-x) * cos(2*pi*x)`.
 * Arithmetic, the functions in MATH_FNS (bare or as `Math.sin`), `pi` and `e` only; anything else is NaN.
 */
export function evalExprAtX(expr: string, x: number): number {
  const trimmed = expr.trim();
  if (!trimmed) return NaN;
  try {
    const result = parseArithmetic(trimmed.replace(/\^/g, '**'), { x, pi: Math.PI, PI: Math.PI, e: Math.E });
    return Number.isFinite(result) ? result : NaN;
  } catch {
    return NaN;
  }
}
