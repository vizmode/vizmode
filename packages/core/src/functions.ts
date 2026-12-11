/**
 * The functions an expression ({"$": "…"}) and a component's code both
 * call, written once, so the manual and the components guide list them
 * in the same words and cannot drift apart. Each is the same function in
 * both: the expression language calls the component kit's (scene's
 * kit.ts and expr.ts), and test/functions.test.ts holds them to one
 * answer for the same arguments.
 */

/** Name, then its arguments with their defaults, as an author calls it. */
export const SHARED_FUNCTIONS: readonly (readonly [string, string])[] = [
  ["clamp", "clamp(x, lo=0, hi=1)"],
  ["lerp", "lerp(a, b, t)"],
  ["smoothstep", "smoothstep(t)"],
  ["remap", "remap(x, a0, a1, b0=0, b1=1) (held at the ends)"],
  ["window", 'window(phase, a, b, ease="smooth")'],
  ["between", "between(s, a, b, fade=0.05)"],
  ["wrap", "wrap(x, period=1)"],
  ["triangle", "triangle(phase)"],
  ["square", "square(phase, duty=0.5)"],
  ["mix", "mix(color1, color2, t) (t held to 0..1)"],
];

/** The shared functions, in one line. */
export function sharedFunctions(): string {
  return SHARED_FUNCTIONS.map(([, sig]) => sig).join(" ");
}

/**
 * Functions only an expression has: what a component's code gets from
 * JavaScript's Math and the kit's vec instead.
 */
export const EXPRESSION_ONLY =
  "sin cos tan asin acos atan atan2(y, x), each in radians, deg(radians) rad(degrees), sqrt abs exp log log10 pow(a, b) floor ceil round sign min max, len dist dot norm for points, polar(r, radians), str(value) fixed(x, digits), format(x, {style, digits, compact, currency}) as '$43,219', '5.0%' or '43K' (guide: math), interp and dual (guide: math), and PI TAU E Infinity";

/**
 * How a component's code differs from an expression: it is TypeScript,
 * run as JavaScript.
 */
export const COMPONENT_DIFFERENCES =
  "A component is TypeScript run as JavaScript, so three things differ from an expression: ^ there is exclusive or, so write a power as x ** 2; % keeps the sign of x (-1 % 3 is -1), where an expression's is never negative (2), as wrap(x, 3) is in both; and its angles are degrees, polar(r, degrees, center?) and every rotate, where an expression's sin, cos and polar take radians. A comparison counts 1 or 0 in arithmetic in both";
