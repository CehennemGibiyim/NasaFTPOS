/**
 * Güvenli (eval kullanmayan) özyinelemeli-iniş ayrıştırıcılı CFITSIO/FITS CalcExp ifade değerlendiricisi.
 * compute_expression satır üretimini ve makro hesaplamalarını eksiksiz destekler.
 */

type Token =
  | { t: "num"; v: number }
  | { t: "str"; v: string }
  | { t: "id"; v: string }
  | { t: "op"; v: string }
  | { t: "lp" }
  | { t: "rp" }
  | { t: "comma" }
  | { t: "q" }
  | { t: "colon" }
  | { t: "eof" };

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '"' || ch === "'") {
      const q = ch;
      i++;
      let s = "";
      while (i < src.length && src[i] !== q) {
        if (src[i] === "\\" && i + 1 < src.length) { i++; s += src[i++]; }
        else s += src[i++];
      }
      if (i >= src.length) throw new Error("Kapanmamış metin dizesi.");
      i++;
      out.push({ t: "str", v: s });
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(src[i + 1] || ""))) {
      const start = i;
      while (i < src.length && /[0-9.]/.test(src[i])) i++;
      if (src[i] === "e" || src[i] === "E" || src[i] === "d" || src[i] === "D") {
        i++;
        if (src[i] === "+" || src[i] === "-") i++;
        while (i < src.length && /[0-9]/.test(src[i])) i++;
      }
      const raw = src.slice(start, i).replace(/d/i, "e");
      const v = Number(raw);
      if (!Number.isFinite(v)) throw new Error(`Geçersiz sayı: ${raw}`);
      out.push({ t: "num", v });
      continue;
    }
    if (/[A-Za-z_#]/.test(ch)) {
      const start = i;
      i++;
      while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) i++;
      out.push({ t: "id", v: src.slice(start, i) });
      continue;
    }
    if (src.slice(i, i + 2) === "**") { out.push({ t: "op", v: "^" }); i += 2; continue; }
    if (src.slice(i, i + 2) === "==") { out.push({ t: "op", v: "==" }); i += 2; continue; }
    if (src.slice(i, i + 2) === "!=" || src.slice(i, i + 2) === "<>") { out.push({ t: "op", v: "!=" }); i += 2; continue; }
    if (src.slice(i, i + 2) === "<=") { out.push({ t: "op", v: "<=" }); i += 2; continue; }
    if (src.slice(i, i + 2) === ">=") { out.push({ t: "op", v: ">=" }); i += 2; continue; }
    if (src.slice(i, i + 2) === "&&") { out.push({ t: "op", v: "&&" }); i += 2; continue; }
    if (src.slice(i, i + 2) === "||") { out.push({ t: "op", v: "||" }); i += 2; continue; }
    if ("+-*/^<>!=&|!".includes(ch)) { out.push({ t: "op", v: ch }); i++; continue; }
    if (ch === "(") { out.push({ t: "lp" }); i++; continue; }
    if (ch === ")") { out.push({ t: "rp" }); i++; continue; }
    if (ch === ",") { out.push({ t: "comma" }); i++; continue; }
    if (ch === "?") { out.push({ t: "q" }); i++; continue; }
    if (ch === ":") { out.push({ t: "colon" }); i++; continue; }
    throw new Error(`Beklenmeyen karakter: "${ch}"`);
  }
  out.push({ t: "eof" });
  return out;
}

export type ExprVal = number | string;

export type CompiledExpr = (row: Record<string, number | string>, rowIndex: number) => ExprVal;

export function compileCalcExp(src: string): CompiledExpr {
  const tokens = tokenize(src);
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  function parseExpr(): (ctx: Record<string, ExprVal>, rowIdx: number) => ExprVal {
    return parseTernary();
  }

  function parseTernary(): (ctx: Record<string, ExprVal>, rowIdx: number) => ExprVal {
    const cond = parseOr();
    if (peek().t === "q") {
      next();
      const a = parseExpr();
      if (peek().t !== "colon") throw new Error("Koşullu ifadede ':' eksik.");
      next();
      const b = parseExpr();
      return (ctx, r) => (truthy(cond(ctx, r)) ? a(ctx, r) : b(ctx, r));
    }
    return cond;
  }

  function parseOr(): (ctx: Record<string, ExprVal>, rowIdx: number) => ExprVal {
    let left = parseAnd();
    for (;;) {
      const tk = peek();
      if ((tk.t === "op" && tk.v === "||") || (tk.t === "id" && tk.v.toUpperCase() === "OR")) {
        next();
        const right = parseAnd();
        const prev = left;
        left = (ctx, r) => (truthy(prev(ctx, r)) || truthy(right(ctx, r)) ? 1 : 0);
      } else break;
    }
    return left;
  }

  function parseAnd(): (ctx: Record<string, ExprVal>, rowIdx: number) => ExprVal {
    let left = parseCompare();
    for (;;) {
      const tk = peek();
      if ((tk.t === "op" && tk.v === "&&") || (tk.t === "id" && tk.v.toUpperCase() === "AND")) {
        next();
        const right = parseCompare();
        const prev = left;
        left = (ctx, r) => (truthy(prev(ctx, r)) && truthy(right(ctx, r)) ? 1 : 0);
      } else break;
    }
    return left;
  }

  function parseCompare(): (ctx: Record<string, ExprVal>, rowIdx: number) => ExprVal {
    let left = parseAdd();
    for (;;) {
      const tk = peek();
      if (tk.t === "op" && ["=", "==", "!=", "<>", "<", "<=", ">", ">="].includes(tk.v)) {
        const op = next() as { t: "op"; v: string };
        const right = parseAdd();
        const prev = left;
        left = (ctx, r) => {
          const a = prev(ctx, r);
          const b = right(ctx, r);
          if (typeof a === "string" || typeof b === "string") {
            const sa = String(a);
            const sb = String(b);
            switch (op.v) {
              case "=": case "==": return sa === sb ? 1 : 0;
              case "!=": case "<>": return sa !== sb ? 1 : 0;
              case "<": return sa < sb ? 1 : 0;
              case "<=": return sa <= sb ? 1 : 0;
              case ">": return sa > sb ? 1 : 0;
              case ">=": return sa >= sb ? 1 : 0;
            }
          }
          const na = num(a), nb = num(b);
          switch (op.v) {
            case "=": case "==": return na === nb ? 1 : 0;
            case "!=": case "<>": return na !== nb ? 1 : 0;
            case "<": return na < nb ? 1 : 0;
            case "<=": return na <= nb ? 1 : 0;
            case ">": return na > nb ? 1 : 0;
            case ">=": return na >= nb ? 1 : 0;
          }
          return 0;
        };
      } else break;
    }
    return left;
  }

  function parseAdd(): (ctx: Record<string, ExprVal>, rowIdx: number) => ExprVal {
    let left = parseMul();
    for (;;) {
      const tk = peek();
      if (tk.t === "op" && (tk.v === "+" || tk.v === "-" || tk.v === "|" || tk.v === "&")) {
        const op = (next() as { t: "op"; v: string }).v;
        const right = parseMul();
        const prev = left;
        left = (ctx, r) => {
          const a = prev(ctx, r), b = right(ctx, r);
          if (op === "|" && typeof a === "number" && typeof b === "number") return (a | b) || 0;
          if (op === "&" && typeof a === "number" && typeof b === "number") return (a & b) || 0;
          return op === "+" ? num(a) + num(b) : num(a) - num(b);
        };
      } else break;
    }
    return left;
  }

  function parseMul(): (ctx: Record<string, ExprVal>, rowIdx: number) => ExprVal {
    let left = parsePow();
    for (;;) {
      const tk = peek();
      if (tk.t === "op" && (tk.v === "*" || tk.v === "/")) {
        const op = (next() as { t: "op"; v: string }).v;
        const right = parsePow();
        const prev = left;
        left = (ctx, r) => {
          const a = num(prev(ctx, r)), b = num(right(ctx, r));
          if (op === "*") return a * b;
          return b === 0 ? NaN : a / b;
        };
      } else break;
    }
    return left;
  }

  function parsePow(): (ctx: Record<string, ExprVal>, rowIdx: number) => ExprVal {
    const base = parseUnary();
    if (peek().t === "op" && (peek() as { t: "op"; v: string }).v === "^") {
      next();
      const exp = parsePow();
      return (ctx, r) => Math.pow(num(base(ctx, r)), num(exp(ctx, r)));
    }
    return base;
  }

  function parseUnary(): (ctx: Record<string, ExprVal>, rowIdx: number) => ExprVal {
    const tk = peek();
    if (tk.t === "op" && (tk.v === "-" || tk.v === "+" || tk.v === "!")) {
      const op = (next() as { t: "op"; v: string }).v;
      const sub = parseUnary();
      if (op === "-") return (ctx, r) => -num(sub(ctx, r));
      if (op === "+") return (ctx, r) => +num(sub(ctx, r));
      return (ctx, r) => (truthy(sub(ctx, r)) ? 0 : 1);
    }
    if (tk.t === "id" && tk.v.toUpperCase() === "NOT") {
      next();
      const sub = parseUnary();
      return (ctx, r) => (truthy(sub(ctx, r)) ? 0 : 1);
    }
    return parsePrimary();
  }

  function parsePrimary(): (ctx: Record<string, ExprVal>, rowIdx: number) => ExprVal {
    const tk = next();
    if (tk.t === "num") return () => tk.v;
    if (tk.t === "str") return () => tk.v;
    if (tk.t === "lp") {
      const inner = parseExpr();
      if (peek().t === "comma") {
        // CFITSIO cond, trueVal, falseVal sözdizimi
        next();
        const a = parseExpr();
        if (peek().t !== "comma") throw new Error("Üçlü ifadede ikinci virgül eksik.");
        next();
        const b = parseExpr();
        if (peek().t !== "rp") throw new Error("Kapanış parantezi eksik.");
        next();
        return (ctx, r) => (truthy(inner(ctx, r)) ? a(ctx, r) : b(ctx, r));
      }
      if (peek().t !== "rp") throw new Error("Kapanış parantezi eksik.");
      next();
      return inner;
    }
    if (tk.t === "id") {
      const name = tk.v;
      const up = name.toUpperCase();
      if (peek().t === "lp") {
        next();
        const args: ((ctx: Record<string, ExprVal>, rowIdx: number) => ExprVal)[] = [];
        if (peek().t !== "rp") {
          args.push(parseExpr());
          while (peek().t === "comma") {
            next();
            args.push(parseExpr());
          }
        }
        if (peek().t !== "rp") throw new Error(`"${name}" çağrısında ')' eksik.`);
        next();
        return compileCall(up, args);
      }
      if (name === "#row" || up === "ROWNUM") return (_ctx, r) => r + 1;
      return (ctx) => {
        // Bir FITS sütunu (örneğin sample.table.fits içindeki PI kanalı),
        // matematik sabitiyle aynı ada sahip olabilir. Sütunlar sabitlerden
        // önce çözümlenmelidir; aksi halde ftselect/ftcalc yanlış satır seçer.
        if (name in ctx) return ctx[name];
        const low = name.toLowerCase();
        for (const k of Object.keys(ctx)) {
          if (k.toLowerCase() === low) return ctx[k];
        }
        if (up === "PI") return Math.PI;
        if (up === "NULL") return NaN;
        if (up === "E") return Math.E;
        if (up === "TRUE") return 1;
        if (up === "FALSE") return 0;
        throw new Error(`Bilinmeyen sütun veya değişken: ${name}`);
      };
    }
    throw new Error("Eksik veya hatalı ifade.");
  }

  const fn = parseExpr();
  if (peek().t !== "eof") throw new Error("İfade sonunda beklenmeyen simge.");
  return (row, rowIndex) => {
    const lowerMap: Record<string, ExprVal> = { ...row };
    for (const [k, v] of Object.entries(row)) lowerMap[k.toLowerCase()] = v;
    return fn(lowerMap, rowIndex);
  };
}

function num(v: ExprVal): number {
  return typeof v === "number" ? v : Number(v);
}

function truthy(v: ExprVal): boolean {
  if (typeof v === "string") return v.length > 0 && v !== "0" && v.toUpperCase() !== "F";
  return Number.isFinite(v) && v !== 0;
}

function compileCall(
  name: string,
  args: ((ctx: Record<string, ExprVal>, rowIdx: number) => ExprVal)[],
): (ctx: Record<string, ExprVal>, rowIdx: number) => ExprVal {
  const need = (n: number) => {
    if (args.length < n) throw new Error(`${name}() en az ${n} argüman ister.`);
  };
  switch (name) {
    case "ABS": need(1); return (c, r) => Math.abs(num(args[0](c, r)));
    case "SQRT": need(1); return (c, r) => { const x = num(args[0](c, r)); return x < 0 ? NaN : Math.sqrt(x); };
    case "EXP": need(1); return (c, r) => Math.exp(num(args[0](c, r)));
    case "LOG": case "LN": need(1); return (c, r) => Math.log(num(args[0](c, r)));
    case "LOG10": need(1); return (c, r) => Math.log10(num(args[0](c, r)));
    case "POW": case "POWER": need(2); return (c, r) => Math.pow(num(args[0](c, r)), num(args[1](c, r)));
    case "SIN": need(1); return (c, r) => Math.sin(num(args[0](c, r)));
    case "COS": need(1); return (c, r) => Math.cos(num(args[0](c, r)));
    case "TAN": need(1); return (c, r) => Math.tan(num(args[0](c, r)));
    case "ARCSIN": case "ASIN": need(1); return (c, r) => Math.asin(num(args[0](c, r)));
    case "ARCCOS": case "ACOS": need(1); return (c, r) => Math.acos(num(args[0](c, r)));
    case "ARCTAN": case "ATAN": need(1); return (c, r) => Math.atan(num(args[0](c, r)));
    case "ARCTAN2": case "ATAN2": need(2); return (c, r) => Math.atan2(num(args[0](c, r)), num(args[1](c, r)));
    case "SINH": need(1); return (c, r) => Math.sinh(num(args[0](c, r)));
    case "COSH": need(1); return (c, r) => Math.cosh(num(args[0](c, r)));
    case "TANH": need(1); return (c, r) => Math.tanh(num(args[0](c, r)));
    case "INT": need(1); return (c, r) => Math.trunc(num(args[0](c, r)));
    case "NINT": case "ROUND": need(1); return (c, r) => Math.round(num(args[0](c, r)));
    case "FLOOR": need(1); return (c, r) => Math.floor(num(args[0](c, r)));
    case "CEIL": case "CEILING": need(1); return (c, r) => Math.ceil(num(args[0](c, r)));
    case "MOD": need(2); return (c, r) => num(args[0](c, r)) % num(args[1](c, r));
    case "MIN": need(2); return (c, r) => Math.min(num(args[0](c, r)), num(args[1](c, r)));
    case "MAX": need(2); return (c, r) => Math.max(num(args[0](c, r)), num(args[1](c, r)));
    case "DEG2RAD": need(1); return (c, r) => (num(args[0](c, r)) * Math.PI) / 180;
    case "RAD2DEG": need(1); return (c, r) => (num(args[0](c, r)) * 180) / Math.PI;
    case "ISNULL": need(1); return (c, r) => (Number.isNaN(num(args[0](c, r))) ? 1 : 0);
    case "IFNULL": need(2); return (c, r) => { const v = args[0](c, r); return Number.isNaN(num(v)) ? args[1](c, r) : v; };
    case "STRCMP": need(2); return (c, r) => String(args[0](c, r)) === String(args[1](c, r)) ? 1 : 0;
    case "STRSTR": need(2); return (c, r) => String(args[0](c, r)).includes(String(args[1](c, r))) ? 1 : 0;
    case "LENGTH": need(1); return (c, r) => String(args[0](c, r)).length;
    case "MIDSTR": need(3); return (c, r) => String(args[0](c, r)).slice(Math.max(0, Math.round(num(args[1](c, r))) - 1), Math.max(0, Math.round(num(args[1](c, r))) - 1) + Math.max(0, Math.round(num(args[2](c, r)))));
    case "EXTRACT": need(3); return (c, r) => String(args[0](c, r)).slice(Math.max(0, Math.round(num(args[1](c, r))) - 1), Math.max(0, Math.round(num(args[2](c, r)))));
    case "UPPER": need(1); return (c, r) => String(args[0](c, r)).toUpperCase();
    case "LOWER": need(1); return (c, r) => String(args[0](c, r)).toLowerCase();
    default:
      throw new Error(`Desteklenmeyen FITS işlevi: ${name}`);
  }
}

export function evalNumericCalcExp(src: string, vars: Record<string, number> = {}): number {
  return num(compileCalcExp(src)(vars, 0));
}
