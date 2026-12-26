// Các mảnh dùng chung để đổi công thức Word và MathType sang LaTeX.
//
// LaTeX tạo ra không có khoảng trắng: bộ đọc đề gộp khoảng trắng và tìm " B." để tách đáp án,
// nên khoảng trắng trong công thức có thể làm câu bị cắt sai. "\alpha x" được ghi là "\alpha{}x".

const SYMBOLS: Record<string, string> = {
  α: "\\alpha", β: "\\beta", γ: "\\gamma", δ: "\\delta", ε: "\\varepsilon", ϵ: "\\epsilon", ζ: "\\zeta",
  η: "\\eta", θ: "\\theta", ϑ: "\\vartheta", ι: "\\iota", κ: "\\kappa", λ: "\\lambda", μ: "\\mu", µ: "\\mu",
  ν: "\\nu", ξ: "\\xi", π: "\\pi", ϖ: "\\varpi", ρ: "\\rho", ϱ: "\\varrho", σ: "\\sigma", ς: "\\varsigma",
  τ: "\\tau", υ: "\\upsilon", φ: "\\varphi", ϕ: "\\phi", χ: "\\chi", ψ: "\\psi", ω: "\\omega",
  Γ: "\\Gamma", Δ: "\\Delta", "∆": "\\Delta", Θ: "\\Theta", Λ: "\\Lambda", Ξ: "\\Xi", Π: "\\Pi", Σ: "\\Sigma",
  Υ: "\\Upsilon", Φ: "\\Phi", Ψ: "\\Psi", Ω: "\\Omega",
  "−": "-", "–": "-", "‐": "-", "×": "\\times", "÷": "\\div", "±": "\\pm", "∓": "\\mp", "·": "\\cdot", "⋅": "\\cdot",
  "∙": "\\cdot", "•": "\\bullet", "∗": "*", "∘": "\\circ", "°": "^{\\circ}", "≤": "\\le", "⩽": "\\leqslant",
  "≥": "\\ge", "⩾": "\\geqslant", "≠": "\\ne", "≈": "\\approx", "≡": "\\equiv", "≅": "\\cong", "∼": "\\sim",
  "≃": "\\simeq", "∝": "\\propto", "≪": "\\ll", "≫": "\\gg", "≲": "\\lesssim", "≳": "\\gtrsim",
  "∞": "\\infty", "∈": "\\in", "∉": "\\notin", "∋": "\\ni", "⊂": "\\subset", "⊃": "\\supset", "⊆": "\\subseteq",
  "⊇": "\\supseteq", "⊄": "\\not\\subset", "⊈": "\\nsubseteq", "∪": "\\cup", "∩": "\\cap", "∅": "\\varnothing",
  "∖": "\\setminus", "∀": "\\forall", "∃": "\\exists", "∄": "\\nexists", "¬": "\\neg", "∧": "\\wedge", "∨": "\\vee",
  "⊕": "\\oplus", "⊗": "\\otimes", "⊥": "\\perp", "∥": "\\parallel", "∦": "\\nparallel", "∠": "\\angle",
  "∡": "\\measuredangle", "△": "\\triangle", "∇": "\\nabla", "∂": "\\partial", "∫": "\\int", "∑": "\\sum", "∏": "\\prod",
  "→": "\\to", "←": "\\leftarrow", "↔": "\\leftrightarrow", "⇒": "\\Rightarrow", "⇐": "\\Leftarrow",
  "⇔": "\\Leftrightarrow", "↑": "\\uparrow", "↓": "\\downarrow", "↦": "\\mapsto", "⟶": "\\longrightarrow",
  "⟹": "\\Longrightarrow", "⟺": "\\Longleftrightarrow", "⇌": "\\rightleftharpoons", "⇄": "\\rightleftarrows",
  "↗": "\\nearrow", "↘": "\\searrow", "∴": "\\therefore", "∵": "\\because", "…": "\\ldots", "⋯": "\\cdots",
  "⋮": "\\vdots", "⋱": "\\ddots", "′": "'", "″": "''", "‴": "'''", ℓ: "\\ell", ℏ: "\\hbar", ℎ: "h", ℜ: "\\Re", ℑ: "\\Im",
  ℝ: "\\mathbb{R}", ℕ: "\\mathbb{N}", ℤ: "\\mathbb{Z}", ℚ: "\\mathbb{Q}", ℂ: "\\mathbb{C}", ℙ: "\\mathbb{P}",
  "⌊": "\\lfloor", "⌋": "\\rfloor", "⌈": "\\lceil", "⌉": "\\rceil", "⟨": "\\langle", "⟩": "\\rangle", "〈": "\\langle",
  "〉": "\\rangle", "‖": "\\|", "∣": "\\mid", "ⅆ": "d", "ⅇ": "e", "ⅈ": "i", "ⅉ": "j", "ⅅ": "D", "√": "\\surd",
  "#": "\\#", $: "\\$", "%": "\\%", "&": "\\&", _: "\\_", "{": "\\{", "}": "\\}", "\\": "\\backslash",
  "~": "\\sim", "^": "\\wedge", " ": "~", "\u00A0": "~", "\u2002": "~", "\u2003": "\\quad", "\u2009": "\\,", "\u205F": "\\:",
  // Toán tử ẩn của Word: áp dụng hàm, nhân, dấu phẩy, cộng.
  "\u2061": "", "\u2062": "", "\u2063": "", "\u2064": "", "\u200B": "",
};

const FUNCTIONS = new Set(
  "arccos arcsin arctan arg cos cosh cot coth csc deg det dim exp gcd hom inf ker lg lim ln log max min Pr sec sin sinh sup tan tanh".split(" "),
);
const LIMIT_FUNCTIONS = /^\\(?:lim|max|min|sup|inf|gcd|det|Pr)$/;

const isAsciiLetter = (c: string) => /^[A-Za-z]$/.test(c);
// Chữ có dấu tiếng Việt không có trong phông toán.
const isAccentedLetter = (c: string) => /^[\u00C0-\u024F\u1E00-\u1EFF\u0300-\u036F]$/u.test(c) && c !== "×" && c !== "÷";

// Nối các mảnh, thêm {} khi tên lệnh đứng ngay trước một chữ cái.
export function join(parts: readonly string[]): string {
  return parts.reduce((all, part) => {
    if (part === "") return all;
    return all + (/\\[A-Za-z]+$/.test(all) && /^[A-Za-z]/.test(part) ? "{}" : "") + part;
  }, "");
}

export function text(value: string): string {
  const parts: string[] = [];
  let plain = "";
  const flush = () => {
    if (plain !== "") parts.push(`\\text{${plain}}`);
    plain = "";
  };
  for (const c of value.normalize("NFC")) {
    if (/^\s$/u.test(c)) plain += "~";
    else if (/^[#$%&_{}]$/.test(c)) plain += `\\${c}`;
    else if (SYMBOLS[c] !== undefined && !/^[-–]$/.test(c)) {
      flush();
      parts.push(SYMBOLS[c]);
    } else plain += c;
  }
  flush();
  return join(parts);
}

export type Style = "italic" | "upright" | "bold" | "bbold" | "script" | "fraktur";
const STYLES: Record<Exclude<Style, "italic">, string> = {
  upright: "mathrm",
  bold: "mathbf",
  bbold: "mathbb",
  script: "mathcal",
  fraktur: "mathfrak",
};

export function functionName(name: string): string {
  return FUNCTIONS.has(name) ? `\\${name}` : `\\operatorname{${name}}`;
}

export function symbols(value: string, style: Style = "italic"): string {
  // Chữ nghiêng, đậm của khối Mathematical Alphanumeric (𝑥, 𝐀) về lại chữ thường.
  const chars = [...value.normalize("NFC").replace(/[\u{1D400}-\u{1D7FF}]/gu, (c) => c.normalize("NFKC"))];
  const parts: string[] = [];
  for (let i = 0; i < chars.length; ) {
    let end = i;
    while (end < chars.length && (isAsciiLetter(chars[end]!) || isAccentedLetter(chars[end]!))) end++;
    const word = chars.slice(i, end).join("");
    if (word === "") {
      const c = chars[i++]!;
      parts.push(SYMBOLS[c] ?? c);
      continue;
    }
    i = end;
    if ([...word].some(isAccentedLetter)) parts.push(text(word));
    else if (style === "italic") parts.push(word);
    else if (style === "upright" && FUNCTIONS.has(word)) parts.push(`\\${word}`);
    else parts.push(`\\${STYLES[style]}{${word}}`);
  }
  return join(parts);
}

const isAtom = (latex: string) => /^(?:[^\\]|\\[A-Za-z]+|\\operatorname\{\w+\}|\\math[a-z]+\{\w+\})$/.test(latex);

export function scripts(base: string, sub: string, sup: string): string {
  const body = base === "" ? "{}" : isAtom(base) ? base : `{${base}}`;
  const raised = /^'+$/.test(sup) ? "\\prime".repeat(sup.length) : sup;
  return body + (sub === "" ? "" : `_{${sub}}`) + (raised === "" ? "" : `^{${raised}}`);
}

const DELIMITERS: Record<string, string> = {
  "": ".", "{": "\\{", "}": "\\}", "|": "|", "∣": "|", "‖": "\\|", "∥": "\\|",
};
const TALL = /\\(?:d?frac|genfrac|sum|prod|int|iint|iiint|oint|sqrt|begin|left|over|under|bigcup|bigcap)/;

// Ngoặc chỉ co giãn khi bên trong cao, để f(x) không bị giãn khoảng cách.
export function fence(left: string, right: string, body: string): string {
  const [l, r] = [left, right].map((c) => DELIMITERS[c] ?? SYMBOLS[c] ?? c) as [string, string];
  const plain = /^[()[\]]$|^\\[{}]$/;
  if (plain.test(l) && plain.test(r) && !TALL.test(body)) return l + body + r;
  return join([`\\left${l}`, body, `\\right${r}`]);
}

// Dấu đặt trên hoặc dưới. Một chữ cái thì dùng dấu nhỏ, nhiều chữ thì dùng dấu kéo dài.
export function accent(kind: "hat" | "tilde" | "arrow" | "bar", body: string): string {
  const [short, long] = {
    hat: ["hat", "widehat"],
    tilde: ["tilde", "widetilde"],
    arrow: ["vec", "overrightarrow"],
    bar: ["overline", "overline"],
  }[kind] as [string, string];
  return `\\${/^(?:[a-z0-9]|\\[a-z]+)$/.test(body) ? short : long}{${body}}`;
}

export const arc = (body: string) => `\\overset{\\frown}{${body}}`;

export function limits(base: string, lower: string, upper: string): string {
  if (LIMIT_FUNCTIONS.test(base)) {
    return `${base}\\limits${lower === "" ? "" : `_{${lower}}`}${upper === "" ? "" : `^{${upper}}`}`;
  }
  const over = upper === "" ? base : `\\overset{${upper}}{${base}}`;
  return lower === "" ? over : `\\underset{${lower}}{${over}}`;
}

const BIG_OPERATORS: Record<string, string> = {
  "∫": "\\int", "∬": "\\iint", "∭": "\\iiint", "∮": "\\oint", "∑": "\\sum", "∏": "\\prod", "∐": "\\coprod",
  "⋃": "\\bigcup", "∪": "\\bigcup", "⋂": "\\bigcap", "∩": "\\bigcap", "⋁": "\\bigvee", "⋀": "\\bigwedge",
};

export function bigOperator(symbol: string, stacked: boolean, lower: string, upper: string, body: string): string {
  const operator = BIG_OPERATORS[symbol] ?? `\\mathop{${symbols(symbol)}}`;
  const hasLimits = lower !== "" || upper !== "";
  return join([
    operator + (hasLimits ? (stacked ? "\\limits" : "\\nolimits") : ""),
    (lower === "" ? "" : `_{${lower}}`) + (upper === "" ? "" : `^{${upper}}`),
    body,
  ]);
}

// Ma trận một cột thường là hệ phương trình, viết như các dòng để phân số không bị thu nhỏ.
export const matrix = (rows: readonly (readonly string[])[]) =>
  rows.length > 1 && rows.every((row) => row.length === 1)
    ? stacked(rows.map((row) => row[0]!))
    : `\\begin{matrix}${rows.map((row) => row.join("&")).join("\\\\")}\\end{matrix}`;

// Nhiều dòng căn trái, như hệ phương trình.
export const stacked = (lines: readonly string[]) =>
  lines.length === 1 ? lines[0]! : `\\begin{aligned}${lines.map((l) => `&${l}`).join("\\\\")}\\end{aligned}`;

// Dấu phẩy thập phân: "0,5" không được giãn thành "0, 5".
export const decimalCommas = (latex: string) => latex.replace(/(\d),(?=\d)/g, "$1{,}");
