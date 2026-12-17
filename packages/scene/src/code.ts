/**
 * The Code component: a syntax-highlighted excerpt, every line and token
 * keyed, with emphasis set through a prop so it animates like anything
 * else. Highlighting is a small lexer here, not a library, so it runs the
 * same on the server and in the viewer.
 */

import { component, z } from "./component.ts";
import { MIN_TEXT_SIZE } from "./lint.ts";
import type { Rendered } from "./element.ts";
import type { Vec } from "./geometry.ts";
import { RenderError } from "./flatten.ts";
import { suggest } from "./suggest.ts";
import * as libm from "./libm.ts";

/** The languages Code highlights; "text" is plain. */
export const LANGS = [
  "ts",
  "js",
  "py",
  "json",
  "sh",
  "c",
  "cpp",
  "rust",
  "go",
  "lean",
  "text",
] as const;

export type Lang = (typeof LANGS)[number];

type Kind =
  | "keyword"
  | "string"
  | "comment"
  | "number"
  | "function"
  | "type"
  | "punct"
  | "plain"
  | "space";

export interface Token {
  readonly text: string;
  readonly kind: Kind;
}

const words = (s: string): ReadonlySet<string> => new Set(s.split(" "));

const C_KEYWORDS =
  "auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while bool true false NULL nullptr alignas alignof constexpr static_assert thread_local typeof _Bool _Atomic _Noreturn _Static_assert _Thread_local _Generic";

const KEYWORDS: Record<Lang, ReadonlySet<string>> = {
  ts: words(
    "abstract as async await break case catch class const continue default delete do else enum export extends false finally for from function if implements import in instanceof interface let new null of private protected public readonly return satisfies static super switch this throw true try type typeof undefined var void while yield",
  ),
  js: words(
    "as async await break case catch class const continue default delete do else export extends false finally for from function if import in instanceof let new null of return static super switch this throw true try typeof undefined var void while yield",
  ),
  py: words(
    "and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return self True try while with yield",
  ),
  json: words("true false null"),
  sh: words(
    "if then else elif fi for while until do done case esac function in return local export set unset echo cd",
  ),
  c: words(C_KEYWORDS),
  cpp: words(
    `${C_KEYWORDS} and asm catch char8_t char16_t char32_t class co_await co_return co_yield concept const_cast consteval constinit decltype delete dynamic_cast explicit export final friend mutable namespace new noexcept not operator or override private protected public reinterpret_cast requires static_cast template this throw try typeid typename using virtual wchar_t xor`,
  ),
  rust: words(
    "as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type union unsafe use where while",
  ),
  go: words(
    "break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var true false nil iota",
  ),
  // Lean 4: commands and term syntax, then the common tactics, which
  // read as the language's verbs in a proof.
  lean: words(
    "theorem lemma def abbrev example instance structure class inductive where extends deriving namespace section end open variable universe import export axiom noncomputable private protected partial mutual set_option attribute macro syntax notation infix infixl infixr prefix postfix fun λ let in have show from by at with match if then else do return for unless calc Type Prop Sort sorry intro intros exact apply refine constructor cases rcases obtain induction use exists simp simp_all simpa dsimp rw rwa rfl norm_num linarith nlinarith ring ring_nf field_simp positivity omega decide aesop trivial assumption contradiction exfalso unfold specialize generalize subst congr ext funext left right push_neg by_contra by_cases gcongr exact_mod_cast norm_cast split_ifs interval_cases tauto",
  ),
  text: new Set(),
};

/**
 * Types that are lower-case words, which the rule that a capitalized
 * name is a type would miss. C and C++ name theirs `size_t`, `pid_t`:
 * those are found by their ending instead.
 */
const BUILTIN_TYPES: Partial<Record<Lang, ReadonlySet<string>>> = {
  rust: words(
    "i8 i16 i32 i64 i128 isize u8 u16 u32 u64 u128 usize f32 f64 bool char str",
  ),
  go: words(
    "bool byte complex64 complex128 error float32 float64 int int8 int16 int32 int64 rune string uint uint8 uint16 uint32 uint64 uintptr any comparable",
  ),
};

/** What may follow a number's digits: C's 10UL and 1.5f, Rust's 1u32. */
const NUMBER_SUFFIX: Partial<Record<Lang, string>> = {
  ts: "n?",
  js: "n?",
  c: "[uUlLfF]*",
  cpp: "[uUlLfF]*",
  rust: "(?:_?[iuf](?:8|16|32|64|128|size))?",
  go: "i?",
};

const IDENTIFIER = /^[A-Za-z_$][\w$]*/;

/**
 * A Lean name: letters of any script (α, ℕ), digits, _, primes, and !
 * or ?, its parts joined by dots, so Nat.succ_le_of_lt and h' are one.
 */
const LEAN_NAME = /^[\p{L}_][\p{L}\p{N}_'!?]*(?:\.[\p{L}_][\p{L}\p{N}_'!?]*)*/u;

/** A Lean block comment, `/- … -/`, which nests, to where it closes. */
function leanBlockComment(rest: string): string {
  let depth = 0;
  for (let i = 0; i < rest.length - 1; i++) {
    if (rest.startsWith("/-", i)) {
      depth++;
      i++;
    } else if (rest.startsWith("-/", i)) {
      depth--;
      i++;
      if (depth === 0) {
        return rest.slice(0, i + 1);
      }
    }
  }
  return rest;
}

/** Splits source into tokens, by kind; whitespace and newlines kept. */
export function lex(source: string, lang: Lang): Token[] {
  const out: Token[] = [];
  if (lang === "text") {
    return source
      .split(/(\n)/)
      .filter((s) => s !== "")
      .map((text) => ({ text, kind: "plain" }));
  }
  const hash = lang === "py" || lang === "sh";
  const slashes = ["ts", "js", "c", "cpp", "rust", "go"].includes(lang);
  const preprocessor = lang === "c" || lang === "cpp";
  // Rust quotes strings only with double quotes: its single quote
  // starts a char or a lifetime, told apart below. Go's backticks
  // quote raw strings, which may span lines, also below.
  const quotes =
    lang === "rust" || lang === "lean"
      ? '"'
      : lang === "c" || lang === "cpp" || lang === "go"
        ? `"'`
        : "\"'`";
  const string = new RegExp(
    `^([${quotes}])(?:\\\\[\\s\\S]|(?!\\1)[^\\\\\\n]|(?<=\`)\\n)*\\1?`,
  );
  const number = new RegExp(
    `^(?:0[xX][\\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\\d[\\d_]*(?:\\.\\d[\\d_]*)?(?:[eE][+-]?\\d+)?)${NUMBER_SUFFIX[lang] ?? ""}`,
  );
  const keywords = KEYWORDS[lang];
  const types = BUILTIN_TYPES[lang];
  let i = 0;
  const push = (text: string, kind: Kind) => {
    out.push({ text, kind });
    i += text.length;
  };
  // Whether only blanks stand between the start of the line and `i`.
  const lineStart = () =>
    /^[ \t]*$/.test(source.slice(source.lastIndexOf("\n", i - 1) + 1, i));
  while (i < source.length) {
    const rest = source.slice(i);
    let m: RegExpExecArray | null;
    if ((m = /^[ \t]+|^\n/.exec(rest)) !== null) {
      push(m[0], "space");
    } else if (
      preprocessor &&
      rest.startsWith("#") &&
      lineStart() &&
      (m = /^#[ \t]*[A-Za-z]+/.exec(rest)) !== null
    ) {
      // A directive is a keyword; what an include names is a string,
      // and the rest of the line lexes as code.
      push(m[0], "keyword");
      const header = /^([ \t]*)(<[^>\n]*>)/.exec(source.slice(i));
      if (/include|import/.test(m[0]) && header !== null) {
        if (header[1] !== "") {
          push(header[1]!, "space");
        }
        push(header[2]!, "string");
      }
    } else if (lang === "lean" && rest.startsWith("--")) {
      push(/^[^\n]*/.exec(rest)![0], "comment");
    } else if (lang === "lean" && rest.startsWith("/-")) {
      push(leanBlockComment(rest), "comment");
    } else if (
      lang === "lean" &&
      ((m = /^#[a-z_]+/.exec(rest)) !== null || (m = /^λ/.exec(rest)) !== null)
    ) {
      // #check, #eval; and λ, which would otherwise start a name.
      push(m[0], "keyword");
    } else if (
      lang === "lean" &&
      (m = /^'(?:\\[^\n]|[^\\'\n])'/.exec(rest)) !== null
    ) {
      // A char. A name keeps its primes (h'), so a quote that starts a
      // token opens one.
      push(m[0], "string");
    } else if (
      (hash && rest.startsWith("#")) ||
      (slashes && rest.startsWith("//"))
    ) {
      push(/^[^\n]*/.exec(rest)![0], "comment");
    } else if (slashes && rest.startsWith("/*")) {
      const end = rest.indexOf("*/", 2);
      push(end < 0 ? rest : rest.slice(0, end + 2), "comment");
    } else if (
      lang === "py" &&
      (rest.startsWith('"""') || rest.startsWith("'''"))
    ) {
      const q = rest.slice(0, 3);
      const end = rest.indexOf(q, 3);
      push(end < 0 ? rest : rest.slice(0, end + 3), "string");
    } else if (
      lang === "cpp" &&
      (m = /^(?:u8|[uUL])?R"([^()\\\s]{0,16})\(/.exec(rest)) !== null
    ) {
      // A raw string runs to `)delimiter"`, newlines and quotes and all.
      const close = `)${m[1]!}"`;
      const end = rest.indexOf(close, m[0].length);
      push(end < 0 ? rest : rest.slice(0, end + close.length), "string");
    } else if (lang === "rust" && (m = /^b?r(#*)"/.exec(rest)) !== null) {
      // A raw string runs to a quote followed by as many hashes.
      const close = `"${m[1]!}`;
      const end = rest.indexOf(close, m[0].length);
      push(end < 0 ? rest : rest.slice(0, end + close.length), "string");
    } else if (lang === "rust" && /^b?'/.test(rest)) {
      // A char, 'a' or '\n', is a string; otherwise 'a is a lifetime.
      m =
        /^b?'(?:\\(?:u\{[\da-fA-F]{1,6}\}|x[\da-fA-F]{2}|[^\n])|[^\\'\n])'/.exec(
          rest,
        );
      if (m !== null) {
        push(m[0], "string");
      } else if ((m = /^'[A-Za-z_]\w*/.exec(rest)) !== null) {
        push(m[0], "keyword");
      } else {
        push(rest[0]!, "punct");
      }
    } else if (
      lang === "rust" &&
      (m = /^b"(?:\\[\s\S]|[^\\"])*"?/.exec(rest)) !== null
    ) {
      push(m[0], "string");
    } else if (lang === "go" && (m = /^`[^`]*`?/.exec(rest)) !== null) {
      push(m[0], "string");
    } else if ((m = string.exec(rest)) !== null) {
      push(m[0], "string");
    } else if ((m = number.exec(rest)) !== null) {
      push(m[0], "number");
    } else if (
      (m = (lang === "lean" ? LEAN_NAME : IDENTIFIER).exec(rest)) !== null
    ) {
      const word = m[0];
      const after = source.slice(i + word.length);
      const kind: Kind = keywords.has(word)
        ? "keyword"
        : /^\s*\(/.test(after) ||
            // A generic one, its parameters lifetimes too: f<'a, T>(…).
            /^\s*<[\w\s,']*>\s*\(/.test(after) ||
            // A Rust macro: println!(…), vec![…].
            (lang === "rust" && /^![([{]/.test(after))
          ? "function"
          : /^[A-Z]/.test(word) ||
              types?.has(word) === true ||
              ((lang === "c" || lang === "cpp") && /[a-z\d]_t$/.test(word))
            ? "type"
            : "plain";
      push(word, kind);
    } else {
      push(rest[0]!, "punct");
    }
  }
  return out;
}

/** A token placed: its line (0-based), column, and kind. */
interface Placed {
  readonly line: number;
  readonly col: number;
  readonly text: string;
  readonly kind: Kind;
}

/** A line of code's height, of the text's size. */
const ROW = 1.55;

const GRAPHEMES = new Intl.Segmenter();

/**
 * How many columns text takes in the monospace grid: one a grapheme
 * cluster, as it is drawn. A letter and its combining accent, or a
 * sign and its emoji variation selector, are two code points in one
 * cell.
 */
function columns(text: string): number {
  return /^[\x20-\x7e]*$/.test(text)
    ? text.length
    : [...GRAPHEMES.segment(text)].length;
}

/** Tokens split into lines, multi-line tokens broken at each newline. */
function layout(tokens: readonly Token[]): {
  placed: Placed[];
  widths: number[];
} {
  const placed: Placed[] = [];
  const widths = [0];
  let line = 0;
  let col = 0;
  for (const t of tokens) {
    const parts = t.text.split("\n");
    parts.forEach((part, k) => {
      if (k > 0) {
        line++;
        col = 0;
        widths.push(0);
      }
      if (part !== "" && t.kind !== "space") {
        placed.push({ line, col, text: part, kind: t.kind });
      }
      col += columns(part);
      if (t.kind !== "space") {
        widths[line] = col;
      }
    });
  }
  return { placed, widths };
}

const COLORS: Record<Kind, string> = {
  keyword: "purple",
  string: "green",
  comment: "gray",
  number: "orange",
  function: "blue",
  type: "teal",
  punct: "gray-light",
  plain: "ink",
  space: "ink",
};

const STYLES = [
  "focus",
  "band",
  "box",
  "underline",
  "squiggle",
  "strike",
  "marker",
] as const;

const DEFAULT_COLOR: Record<(typeof STYLES)[number], string> = {
  focus: "yellow",
  band: "yellow",
  box: "yellow",
  underline: "yellow",
  squiggle: "red",
  strike: "red",
  marker: "yellow",
};

const emphasisSchema = z
  .object({
    lines: z
      .union([z.number().int(), z.tuple([z.number().int(), z.number().int()])])
      .optional(),
    token: z.string().optional(),
    range: z
      .string()
      .regex(
        /^l\d+:\d+-\d+$/,
        'a range is "l<line>:<first column>-<last column>", such as "l14:8-21"',
      )
      .optional(),
    style: z.enum(STYLES).default("band"),
    color: z.string().optional(),
  })
  .refine(
    (e) =>
      [e.lines, e.token, e.range].filter((x) => x !== undefined).length === 1,
    {
      message: 'give exactly one of "lines", "token" or "range"',
    },
  );

/**
 * The file label's size: a step smaller than the code, but never under
 * the smallest text the check accepts while the code itself is at or
 * over it, so a panel that passes the check passes it with its label.
 */
function fileSize(size: number): number {
  return Math.max(size * 0.85, Math.min(size, MIN_TEXT_SIZE));
}

export const Code = component({
  describe:
    'Syntax-highlighted code: pass "source" (and "lang": ts js py json sh c cpp rust go lean text); common indentation is removed. Lines are numbered from "start". "show": [a, b] shows only lines a to b of a longer source; set it to scroll. "emphasis" lists marks on lines ({"lines": 12} or [12, 18]), a token ({"token": "submit"}, "submit#2" for its second use) or a character range ({"range": "l14:8-21"}), each with a style. Styles carry meaning: band, box, marker and underline point at code (this part, here); focus dims the rest; squiggle says the code is wrong (red an error, yellow a warning), so never squiggle correct code; strike says it is removed or obsolete. A squiggle, underline or strike on lines runs under the text of each line. Change emphasis with set, at a word, and it animates. "cursor": a line number draws a debugger\'s current-line arrow in the gutter; give it {"$": "pc"} and it follows the param, gliding between lines as the param animates. Anchors: l12 (the end of the text of line 12), l12start, l12left and l12right (the edges of the panel at line 12), and each identifier by name (its first use); an expression reads a line by a number it computes, @code.line(pt) (@code.line(pt).y, @code.line(pt).right). Parts, for Connectors and placement ("code.l12", "code.submit"): each line across the panel, and the first use of each identifier. "file" names the file over the panel ("src/session.ts"); with "repo", the repository\'s address ("https://github.com/org/repo", or a base ending in the branch for other hosts), clicking the panel in the viewer opens the file at the lines shown. Keyed parts: file, opens (the arrow out).',
  props: z.object({
    source: z.string(),
    lang: z.enum(LANGS).default("ts"),
    size: z.number().positive().default(0.26),
    start: z.number().int().default(1),
    numbers: z.boolean().default(true),
    panel: z.boolean().default(true),
    show: z.tuple([z.number().int(), z.number().int()]).optional(),
    emphasis: z.array(emphasisSchema).default([]),
    cursor: z.number().optional(),
    /** The file the code is from, shown over the panel. */
    file: z.string().optional(),
    /** Where the repository's files are, to link the file and its lines. */
    repo: z.string().optional(),
  }),
  indexed: { line: "l" },
  link: (p, ctx) => fileLink(p, geometry(p, ctx)),
  render: (p, ctx) => {
    const g = geometry(p, ctx);
    const out: Rendered[] = [];
    if (p.file !== undefined) {
      const b = panel(p, g);
      const size = fileSize(p.size);
      const header: Rendered = {
        kind: "text",
        key: "file",
        // The lines it shows, as the link opens them.
        text: `${p.file}  ${lineSpan(g)}`,
        font: "mono",
        size,
        color: "gray-light",
        at: [b.x0 + 0.08, b.y1 + FILE_GAP],
        align: "left",
        valign: "bottom",
      };
      out.push(header);
      if (fileLink(p, g) !== undefined) {
        // An arrow out after the name, drawn, since the bundled faces
        // have no such glyph: the panel opens the file.
        const right = ctx.ink(header).x1 + size * 0.5;
        const y = b.y1 + FILE_GAP + size * 0.3;
        const h = size * 0.55;
        out.push({
          kind: "path",
          key: "opens",
          d: `M ${right} ${y} L ${right + h} ${y + h} M ${right + h * 0.35} ${y + h} L ${right + h} ${y + h} L ${right + h} ${y + h * 0.35}`,
          stroke: "gray-light",
          fill: null,
          width: 0.018,
        });
      }
    }
    if (p.panel) {
      const b = panel(p, g);
      out.push({
        kind: "path",
        key: "panel",
        d: rectPath(b.x0, b.y0, b.x1, b.y1, 0.12),
        fill: "#121212",
        stroke: "gray-dark",
        width: 0.02,
      });
    }
    if (p.cursor !== undefined) {
      out.push(cursor(p.cursor, p, g, ctx));
    }
    // Emphasis drawn behind the code: bands, then markers.
    const focus = p.emphasis
      .filter((e) => e.style === "focus")
      .map((e) => target(e, g))
      .filter((t): t is Box => t !== null);
    // Keyed by style and order within it: a band that moves to other
    // lines slides there, while a squiggle replaced by a marker fades.
    const nth = new Map<string, number>();
    p.emphasis.forEach((e) => {
      const b = target(e, g);
      if (b === null) {
        if (e.token !== undefined) {
          const why = missingToken(e.token, g);
          if (why !== null) {
            ctx.warn(`emphasis on ${why}`, "emphasis");
          }
        }
        return;
      }
      const color = e.color ?? DEFAULT_COLOR[e.style];
      const k = nth.get(e.style) ?? 0;
      nth.set(e.style, k + 1);
      const key = `${e.style}${k}`;
      const style = e.style;
      if (
        e.lines !== undefined &&
        (style === "underline" || style === "strike" || style === "squiggle")
      ) {
        // Under each line's own text, as an editor marks a statement.
        textSpans(e.lines, g).forEach((t, i) => {
          out.push(stroke(style, `${key}.${i}`, t, color));
        });
        return;
      }
      if (e.style === "band") {
        out.push({
          kind: "path",
          key,
          d: rectPath(b.x0 - 0.08, b.y0, b.x1 + 0.08, b.y1, 0.05),
          fill: color,
          stroke: null,
          opacity: 0.2,
        });
      } else if (e.style === "box") {
        out.push({
          kind: "path",
          key,
          d: rectPath(b.x0 - 0.06, b.y0, b.x1 + 0.06, b.y1, 0.06),
          fill: null,
          stroke: color,
          width: 0.03,
        });
      } else if (
        e.style === "underline" ||
        e.style === "strike" ||
        e.style === "squiggle"
      ) {
        out.push(stroke(e.style, key, b, color));
      } else if (e.style === "marker") {
        out.push(
          line(
            key,
            [g.x0 - 0.18, b.y0 + 0.03],
            [g.x0 - 0.18, b.y1 - 0.03],
            color,
            0.05,
          ),
        );
      }
    });
    const shown = (row: number) => row >= 0 && row < g.widths.length;
    if (p.numbers) {
      Array.from({ length: g.count }, (_, i) => i + g.start - g.first).forEach(
        (n) => {
          out.push({
            kind: "text",
            key: `n${g.first + n}`,
            text: String(g.first + n),
            ...(shown(n) ? {} : { opacity: 0 }),
            font: "mono",
            size: p.size,
            color: "gray-dark",
            at: [g.x0 - 0.35, -n * g.lh],
            align: "right",
            valign: "middle",
          });
        },
      );
    }
    let k = 0;
    let last = -1;
    for (const t of g.every) {
      k = t.line === last ? k + 1 : 0;
      last = t.line;
      const tb: Box = {
        x0: t.col * g.cw,
        x1: (t.col + columns(t.text)) * g.cw,
        y0: -t.line * g.lh - g.lh / 2,
        y1: -t.line * g.lh + g.lh / 2,
      };
      const dim = focus.length > 0 && !focus.some((f) => overlaps(f, tb));
      out.push({
        kind: "text",
        key: `l${g.first + t.line}/t${k}`,
        text: t.text,
        font: "mono",
        size: p.size,
        // Its row, so a piece that joins across lines (⎿ ⎜) spans it.
        leading: ROW,
        color: COLORS[t.kind],
        at: [t.col * g.cw, -t.line * g.lh],
        align: "left",
        valign: "middle",
        ...(!shown(t.line) ? { opacity: 0 } : dim ? { opacity: 0.3 } : {}),
      });
    }
    return out;
  },
  // The box is the window, whatever lines are drawn outside it, and
  // the file's name over it.
  bounds: (p, ctx) => {
    const g = geometry(p, ctx);
    const b = p.panel
      ? panel(p, g)
      : { x0: 0, y0: g.y1, x1: g.x1, y1: g.lh / 2 };
    const top =
      p.file === undefined ? b.y1 : b.y1 + FILE_GAP + fileSize(p.size) * 1.2;
    return [b.x0, b.y0, b.x1, top];
  },
  anchors: (p, ctx) => {
    const g = geometry(p, ctx);
    const out: Record<string, Vec> = {};
    const edge = panel(p, g);
    g.widths.forEach((w, n) => {
      const y = -n * g.lh;
      out[`l${g.first + n}`] = [w * g.cw + 0.15, y];
      out[`l${g.first + n}start`] = [g.firsts[n]! * g.cw - 0.1, y];
      out[`l${g.first + n}left`] = [edge.x0, y];
      out[`l${g.first + n}right`] = [edge.x1, y];
    });
    for (const t of g.placed) {
      if (
        /^[A-Za-z_]\w*$/.test(t.text) &&
        t.kind !== "keyword" &&
        !(t.text in out) &&
        !RESERVED.has(t.text)
      ) {
        out[t.text] = [
          (t.col + columns(t.text) / 2) * g.cw,
          -t.line * g.lh + g.lh / 2,
        ];
      }
    }
    return out;
  },
  parts: (p, ctx) => {
    const g = geometry(p, ctx);
    const edge = panel(p, g);
    const out: Record<string, [number, number, number, number]> = {};
    g.widths.forEach((_, n) => {
      out[`l${g.first + n}`] = [
        edge.x0,
        -n * g.lh - g.lh / 2,
        edge.x1,
        -n * g.lh + g.lh / 2,
      ];
    });
    for (const t of g.placed) {
      if (
        /^[A-Za-z_]\w*$/.test(t.text) &&
        t.kind !== "keyword" &&
        !(t.text in out)
      ) {
        out[t.text] = [
          t.col * g.cw - 0.04,
          -t.line * g.lh - g.lh / 2,
          (t.col + columns(t.text)) * g.cw + 0.04,
          -t.line * g.lh + g.lh / 2,
        ];
      }
    }
    return out;
  },
});

/** Room between the panel's top and the file's name over it. */
const FILE_GAP = 0.1;

/** The lines a panel shows, as a file's line numbers: "L12-L30". */
function lineSpan(g: Geometry): string {
  const last = g.first + g.widths.length - 1;
  return last > g.first ? `L${g.first}-L${last}` : `L${g.first}`;
}

/**
 * Where a Code panel's file is, at the lines it shows: the repository's
 * address, the file's path, and the lines as GitHub and its imitators
 * mark them ("#L12-L30"). A GitHub repository's bare address gains
 * "/blob/HEAD", its default branch; another host's base must name its
 * branch itself. None without both a file and a repository, and none
 * for an address that is not http or https, which a viewer would not
 * open.
 */
function fileLink(
  p: { file?: string | undefined; repo?: string | undefined },
  g: Geometry,
): string | undefined {
  if (p.file === undefined || p.repo === undefined) {
    return undefined;
  }
  if (!/^https?:\/\/[^\s/]+/i.test(p.repo)) {
    throw new RenderError(
      `"${p.repo}" is not an http or https address; give the repository's, such as "https://github.com/org/repo"`,
      "repo",
    );
  }
  let base = p.repo.replace(/\/+$/, "");
  if (/^https:\/\/github\.com\/[^/]+\/[^/]+$/i.test(base)) {
    base += "/blob/HEAD";
  }
  const path = p.file
    .replace(/^\.?\/+/, "")
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  return `${base}/${path}#${lineSpan(g)}`;
}

/**
 * The current-line arrow in the gutter, as a debugger draws it, at line
 * `at`. Between two lines it sits between them, so a cursor driven by an
 * animated param glides down the code rather than jumping. It is one
 * mark with one key wherever it is, so a set that moves it slides it.
 * Off the shown lines it is drawn but hidden, at its row, so a scroll
 * brings it in with its line.
 */
function cursor(
  at: number,
  p: { numbers: boolean },
  g: Geometry,
  ctx: { warn(message: string, prop?: string): void },
): Rendered {
  if (at < g.start - 0.5 || at > g.last + 0.5) {
    ctx.warn(
      `cursor ${formatLine(at)} is outside the code, whose lines run from ${g.start} to ${g.last}`,
      "cursor",
    );
  }
  const row = at - g.first;
  const y = -row * g.lh;
  // Just inside the panel's left edge, clear of the line numbers.
  const x0 = panel(p, g).x0 + 0.07;
  const h = Math.min(0.2, g.lh * 0.6);
  const w = h * 0.85;
  const shown = row > -0.5 && row < g.widths.length - 0.5;
  return {
    kind: "path",
    key: "cursor",
    d: `M${x0} ${y + h / 2} L${x0 + w} ${y} L${x0} ${y - h / 2} Z`,
    fill: "yellow",
    stroke: null,
    ...(shown ? {} : { opacity: 0 }),
  };
}

function formatLine(n: number): string {
  return String(Number(n.toFixed(3)));
}

/** Names box anchors already take. */
const RESERVED = new Set([
  "left",
  "right",
  "top",
  "bottom",
  "center",
  "topLeft",
  "topRight",
  "bottomLeft",
  "bottomRight",
]);

interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

interface Geometry {
  /** The shown lines' tokens, rows counted from the first shown line. */
  readonly placed: Placed[];
  /** Every line's tokens, rows counted the same way, for scrolling. */
  readonly every: Placed[];
  /** How many lines the whole source has. */
  readonly count: number;
  /** Each shown line's end column, and its first non-space column. */
  readonly widths: number[];
  readonly firsts: number[];
  /** The number of the first shown line. */
  readonly first: number;
  /** The number of the source's last line, for the gutter's width. */
  readonly last: number;
  /** A character's advance, and a line's height. */
  readonly cw: number;
  readonly lh: number;
  /** The code's extent: x from 0, y down from the first line's middle. */
  readonly x0: number;
  readonly x1: number;
  readonly y1: number;
  readonly start: number;
}

function geometry(
  p: {
    source: string;
    lang: Lang;
    size: number;
    start: number;
    show?: readonly [number, number] | undefined;
  },
  ctx: { measure(r: Rendered): { x0: number; x1: number } },
): Geometry {
  const source = dedent(p.source.replace(/\t/g, "  ").replace(/\s+$/, ""));
  const all = layout(lex(source, p.lang));
  const total = all.widths.length;
  const lastLine = p.start + total - 1;
  const [a, b] =
    p.show === undefined
      ? [p.start, lastLine]
      : [
          Math.min(lastLine, Math.max(p.start, Math.min(...p.show))),
          Math.max(p.start, Math.min(lastLine, Math.max(...p.show))),
        ];
  const lo = a - p.start;
  const hi = b - p.start;
  // Rows count from the first shown line; lines outside the window keep
  // their rows (negative above it), so a scroll slides them in and out.
  const every = all.placed.map((t) => ({ ...t, line: t.line - lo }));
  const placed = every.filter((t) => t.line >= 0 && t.line <= hi - lo);
  const widths = all.widths.slice(lo, hi + 1);
  // Each row's first column, in one pass over the tokens rather than
  // one a row, which a long source made quadratic.
  const least = new Map<number, number>();
  for (const t of placed) {
    least.set(t.line, Math.min(least.get(t.line) ?? t.col, t.col));
  }
  const firsts = widths.map((w, r) => least.get(r) ?? w);
  const ten = ctx.measure({
    kind: "text",
    text: "0000000000",
    font: "mono",
    size: p.size,
  });
  const cw = (ten.x1 - ten.x0) / 10;
  const lh = p.size * ROW;
  return {
    placed,
    every,
    count: total,
    first: a,
    widths,
    firsts,
    last: lastLine,
    cw,
    lh,
    x0: 0,
    // As wide as the whole source, so scrolling never resizes the panel.
    x1: all.widths.reduce((m, w) => Math.max(m, w), 1) * cw,
    y1: -(widths.length - 1) * lh - lh / 2,
    start: p.start,
  };
}

/** Removes the indentation every non-blank line shares. */
function dedent(source: string): string {
  const lines = source.split("\n");
  const indents = lines
    .filter((l) => l.trim() !== "")
    .map((l) => /^ */.exec(l)![0].length);
  const cut = indents.length === 0 ? 0 : Math.min(...indents);
  return cut === 0 ? source : lines.map((l) => l.slice(cut)).join("\n");
}

/** Each line's text, first non-space character to last, for lines a to b. */
function textSpans(
  lines: number | readonly [number, number],
  g: Geometry,
): Box[] {
  const [a, b] =
    typeof lines === "number"
      ? [lines, lines]
      : [Math.min(...lines), Math.max(...lines)];
  const out: Box[] = [];
  for (
    let n = Math.max(a, g.first);
    n <= Math.min(b, g.first + g.widths.length - 1);
    n++
  ) {
    const r = n - g.first;
    if (g.widths[r]! > g.firsts[r]!) {
      out.push({
        x0: g.firsts[r]! * g.cw,
        x1: g.widths[r]! * g.cw,
        y0: -r * g.lh - g.lh / 2,
        y1: -r * g.lh + g.lh / 2,
      });
    }
  }
  return out;
}

/** An underline, a strike-through, or a squiggle under a box of text. */
function stroke(
  style: "underline" | "strike" | "squiggle",
  key: string,
  b: Box,
  color: string,
): Rendered {
  if (style === "underline") {
    return line(key, [b.x0, b.y0 + 0.03], [b.x1, b.y0 + 0.03], color, 0.025);
  }
  if (style === "strike") {
    return line(
      key,
      [b.x0, (b.y0 + b.y1) / 2],
      [b.x1, (b.y0 + b.y1) / 2],
      color,
      0.025,
    );
  }
  const pts: Vec[] = [];
  for (let x = b.x0; x <= b.x1 + 1e-9; x += 0.03) {
    pts.push([
      x,
      b.y0 + 0.035 + 0.025 * libm.sin(((x - b.x0) / 0.12) * 2 * Math.PI),
    ]);
  }
  return {
    kind: "path",
    key,
    d: polylinePath(pts),
    fill: null,
    stroke: color,
    width: 0.022,
    cap: "round",
    join: "round",
  };
}

/** The panel behind the code, gutter included. */
function panel(p: { numbers: boolean }, g: Geometry): Box {
  return {
    x0: g.x0 - 0.3 - (p.numbers ? gutter(g) : 0),
    y0: g.y1 - 0.25,
    x1: g.x1 + 0.3,
    y1: 0.25 + g.lh / 2,
  };
}

/** Where an emphasis falls, in the component's coordinates; null if nowhere. */
function target(
  e: {
    lines?: number | [number, number] | undefined;
    token?: string | undefined;
    range?: string | undefined;
  },
  g: Geometry,
): Box | null {
  const row = (n: number) => n - g.first;
  const lineBox = (a: number, b: number): Box | null => {
    const lo = Math.max(0, row(a));
    const hi = Math.min(g.widths.length - 1, row(b));
    return lo > hi
      ? null
      : {
          x0: 0,
          x1: g.x1,
          y0: -hi * g.lh - g.lh / 2,
          y1: -lo * g.lh + g.lh / 2,
        };
  };
  if (e.lines !== undefined) {
    const [a, b] = typeof e.lines === "number" ? [e.lines, e.lines] : e.lines;
    return lineBox(Math.min(a, b), Math.max(a, b));
  }
  if (e.range !== undefined) {
    const m = /^l(\d+):(\d+)-(\d+)$/.exec(e.range)!;
    const r = row(Number(m[1]));
    if (r < 0 || r >= g.widths.length) {
      return null;
    }
    const a = Math.min(Number(m[2]), Number(m[3])) - 1;
    const b = Math.max(Number(m[2]), Number(m[3]));
    return {
      x0: a * g.cw,
      x1: b * g.cw,
      y0: -r * g.lh - g.lh / 2,
      y1: -r * g.lh + g.lh / 2,
    };
  }
  const hash = e.token!.lastIndexOf("#");
  const name = hash > 0 ? e.token!.slice(0, hash) : e.token!;
  const nth = hash > 0 ? Number(e.token!.slice(hash + 1)) : 1;
  let seen = 0;
  for (const t of g.placed) {
    if (t.text === name && ++seen === nth) {
      return {
        x0: t.col * g.cw,
        x1: (t.col + columns(t.text)) * g.cw,
        y0: -t.line * g.lh - g.lh / 2,
        y1: -t.line * g.lh + g.lh / 2,
      };
    }
  }
  return null;
}

/**
 * Why a token emphasis marks nothing, or null when the token is in the
 * source but scrolled out of the shown lines, where it marks nothing
 * on purpose. A string or comment is one token, so a name written
 * inside one, as `first` in "{first}", cannot be marked by name; a
 * range can mark it. The message lists the tokens there are.
 */
function missingToken(token: string, g: Geometry): string | null {
  const every = g.every;
  const hash = token.lastIndexOf("#");
  const name = hash > 0 ? token.slice(0, hash) : token;
  const nth = hash > 0 ? Number(token.slice(hash + 1)) : 1;
  const uses = every.filter((t) => t.text === name).length;
  if (uses >= nth) {
    return null;
  }
  const word = new RegExp(
    `(^|[^\\w$])(${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})($|[^\\w$])`,
  );
  const inside = every.flatMap((t) => {
    const m =
      t.kind === "string" || t.kind === "comment" ? word.exec(t.text) : null;
    return m === null
      ? []
      : [{ t, at: columns(t.text.slice(0, m.index + m[1]!.length)) }];
  });
  const names = [
    ...new Set(
      every
        .filter((t) => /^[A-Za-z_$][\w$]*$/.test(t.text))
        .filter((t) => t.kind !== "keyword")
        .map((t) => t.text),
    ),
  ];
  const listed =
    names.length === 0
      ? ""
      : `; its tokens: ${names.slice(0, 20).join(", ")}${names.length > 20 ? ", …" : ""}`;
  // A range counts columns from 1, both ends included.
  const first = inside[0];
  const from = first === undefined ? 0 : first.t.col + first.at + 1;
  const where =
    first === undefined
      ? ""
      : `, but ${uses === 0 ? "it appears" : "its other uses appear"} only inside a ${first.t.kind}, which is one token; to mark it there, use {"range": "l${first.t.line + g.first}:${from}-${from + columns(name) - 1}"}`;
  const count =
    uses === 0
      ? `"${name}" is not a token of the code`
      : `"${token}" marks nothing: "${name}" is used ${uses === 1 ? "once" : `${uses} times`}`;
  const near = uses === 0 ? suggest(name, names) : "";
  return `token "${token}": ${count}${where}${near}${listed}`;
}

/** The width the line numbers take, left of the code. */
function gutter(g: Geometry): number {
  const digits = String(g.last).length;
  return digits * g.cw + 0.35;
}

function overlaps(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

function line(
  key: string,
  a: Vec,
  b: Vec,
  color: string,
  width: number,
): Rendered {
  return {
    kind: "path",
    key,
    d: polylinePath([a, b]),
    fill: null,
    stroke: color,
    width,
    cap: "round",
  };
}

function polylinePath(pts: readonly Vec[]): string {
  return pts
    .map(
      (q, i) => `${i === 0 ? "M" : "L"}${q[0].toFixed(4)} ${q[1].toFixed(4)}`,
    )
    .join(" ");
}

function rectPath(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
): string {
  const rr = Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2);
  return [
    `M${x0 + rr} ${y0}`,
    `L${x1 - rr} ${y0}`,
    `Q${x1} ${y0} ${x1} ${y0 + rr}`,
    `L${x1} ${y1 - rr}`,
    `Q${x1} ${y1} ${x1 - rr} ${y1}`,
    `L${x0 + rr} ${y1}`,
    `Q${x0} ${y1} ${x0} ${y1 - rr}`,
    `L${x0} ${y0 + rr}`,
    `Q${x0} ${y0} ${x0 + rr} ${y0}`,
    "Z",
  ].join(" ");
}
