/** Minimal LaTeX → math tree for school formulas; converted to Word equations (OMML) by the DOCX exporter. */
export type MathNode =
  | { t: 'run'; v: string }
  | { t: 'frac'; n: MathNode[]; d: MathNode[] }
  | { t: 'sup'; base: MathNode[]; sup: MathNode[] }
  | { t: 'sub'; base: MathNode[]; sub: MathNode[] }
  | { t: 'sqrt'; body: MathNode[]; degree?: MathNode[] };

const SYMBOLS: Record<string, string> = {
  cdot: '·', times: '×', div: ':', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈', pm: '±', mp: '∓',
  ldots: '…', dots: '…', cdots: '⋯', pi: 'π', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', angle: '∠', circ: '°', degree: '°',
  in: '∈', notin: '∉', subset: '⊂', cup: '∪', cap: '∩', emptyset: '∅', varnothing: '∅', infty: '∞', to: '→', rightarrow: '→', Rightarrow: '⇒',
  quad: ' ', qquad: '  ', ',': ' ', ';': ' ', ':': ' ', '!': '', ' ': ' ', '%': '%', '{': '{', '}': '}', '#': '#', '&': '&', '_': '_', lbrace: '{', rbrace: '}',
  langle: '⟨', rangle: '⟩', vert: '|', lvert: '|', rvert: '|', mid: '|', parallel: '∥', perp: '⊥', triangle: '△', sim: '∼', equiv: '≡', lt: '<', gt: '>',
};
const TEXT_CMDS = new Set(['text', 'mathrm', 'textbf', 'mathbf', 'operatorname', 'textit', 'mathit', 'mbox']);
const FRAC = new Set(['frac', 'dfrac', 'tfrac', 'cfrac']);

export function parseLatex(src: string): MathNode[] {
  let i = 0;
  const readCommand = () => { // at '\'
    i++;
    if (i < src.length && !/[a-zA-Z]/.test(src[i]!)) return src[i++]!;
    let name = ''; while (i < src.length && /[a-zA-Z]/.test(src[i]!)) name += src[i++];
    return name;
  };
  const skipWs = () => { while (i < src.length && /\s/.test(src[i]!)) i++; };
  const readRawGroup = (): string => {
    skipWs();
    if (src[i] !== '{') return src[i++] ?? '';
    let depth = 0, out = '';
    for (; i < src.length; i++) { const c = src[i]!; if (c === '{') { if (depth++ === 0) continue; } else if (c === '}') { if (--depth === 0) { i++; break; } } out += c; }
    return out;
  };
  const readArg = (): MathNode[] => {
    skipWs();
    if (src[i] === '{') return parseLatex(readRawGroup());
    if (src[i] === '\\') { const start = i; readCommand(); return parseLatex(src.slice(start, i)); }
    return src[i] ? [{ t: 'run', v: src[i++]! }] : [];
  };
  const out: MathNode[] = [];
  const push = (n: MathNode) => { const last = out[out.length - 1]; if (n.t === 'run' && last?.t === 'run') last.v += n.v; else out.push(n); };
  const popBase = (): MathNode[] => {
    const last = out.pop(); if (!last) return [{ t: 'run', v: '' }];
    if (last.t === 'run' && last.v.length > 1) { const m = last.v.match(/(\d+|.)$/u)!; const head = last.v.slice(0, -m[0].length); if (head) out.push({ t: 'run', v: head }); return [{ t: 'run', v: m[0] }]; }
    return [last];
  };
  while (i < src.length) {
    const c = src[i]!;
    if (/\s/.test(c)) { i++; continue; }
    if (c === '{') { parseLatex(readRawGroup()).forEach(push); continue; }
    if (c === '^' || c === '_') { i++; const base = popBase(); const arg = readArg(); out.push(c === '^' ? { t: 'sup', base, sup: arg } : { t: 'sub', base, sub: arg }); continue; }
    if (c === '\\') {
      const name = readCommand();
      if (FRAC.has(name)) { const n = readArg(); const d = readArg(); out.push({ t: 'frac', n, d }); continue; }
      if (name === 'sqrt') { skipWs(); let degree: MathNode[] | undefined; if (src[i] === '[') { const end = src.indexOf(']', i); degree = parseLatex(src.slice(i + 1, end)); i = end + 1; } out.push({ t: 'sqrt', body: readArg(), ...(degree ? { degree } : {}) }); continue; }
      if (TEXT_CMDS.has(name)) { push({ t: 'run', v: readRawGroup() }); continue; }
      if (name === 'left' || name === 'right' || name === 'big' || name === 'Big' || name === 'bigl' || name === 'bigr') { skipWs(); if (src[i] === '\\') { const d = readCommand(); push({ t: 'run', v: SYMBOLS[d] ?? (d === '.' ? '' : d) }); } else if (src[i] === '.') i++; else push({ t: 'run', v: src[i++] ?? '' }); continue; }
      if (name === 'overline' || name === 'underline' || name === 'boxed' || name === 'displaystyle' || name === 'mathbf') { if (name !== 'displaystyle') readArg().forEach(push); continue; }
      push({ t: 'run', v: SYMBOLS[name] ?? name });
      continue;
    }
    push({ t: 'run', v: c === '-' ? '−' : c === '*' ? '·' : c });
    i++;
  }
  return out;
}
