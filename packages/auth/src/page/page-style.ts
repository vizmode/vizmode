/**
 * The style of sign-in's pages, in three layers:
 *
 * 1. Tokens. The brand's colors (brand/tokens.css) under the site's
 *    names, following the system's light or dark theme as the site
 *    does (packages/ui/src/tokens.css): its layers of depth (the page,
 *    a surface on it, a well sunk into it) and their shadows, so the
 *    sign-in card stands off the page as the site's cards do, and the
 *    scales every
 *    size here comes from: space on Radix Themes' 4 px scale, two
 *    radii and a full one, the site's type sizes, and one control
 *    height.
 * 2. Components the site has too: .button, .badge, .note, links and the
 *    focus ring, with the site's values, so a person crossing from the
 *    site to sign-in meets the same controls.
 * 3. The pages' own parts: the frame, the provider buttons (whose sizes
 *    are Google's, by its guidelines), consent, states, and the form.
 *
 * The pages run no script, so where the site would use a Radix
 * component they use the native element it is built on, with the same
 * semantics: a form button for switching account, <details> for the
 * developer's detail, a labeled checkbox and fields.
 *
 * To share one stylesheet with the site, move the first two layers into
 * a package both import. Inline in every page, as the CSP allows styles
 * and nothing else inline; the fonts are this Worker's own
 * (page-assets.ts).
 */

export const STYLE = `
@font-face {
  font-family: "Inter";
  src: url("/signin/assets/inter-400.woff2") format("woff2");
  font-weight: 400;
  font-display: swap;
}
@font-face {
  font-family: "Inter";
  src: url("/signin/assets/inter-600.woff2") format("woff2");
  font-weight: 600;
  font-display: swap;
}
@font-face {
  font-family: "Inter Display";
  src: url("/signin/assets/inter-display-600.woff2") format("woff2");
  font-weight: 600;
  font-display: swap;
}
@font-face {
  font-family: "Google Sans";
  src: url("/signin/assets/google-sans-500.woff2") format("woff2");
  font-weight: 500;
  font-display: block;
}

/* 1. Tokens */

:root {
  /* Color: brand/tokens.css, under the site's names. */
  --vm-ground: #191919;
  --vm-page: #141414;
  --vm-surface: #1f1f1f;
  --vm-well: #0f0f0f;
  --vm-line: rgba(255, 255, 255, 0.1);
  --vm-line-strong: rgba(255, 255, 255, 0.18);
  --vm-ink: #f1efe8;
  --vm-dim-text: #9f9e99;
  --vm-between: #a7cbea;
  --vm-cue: #58a6e8;
  --vm-attention: #ee9a4d;

  /* Faces */
  --vm-display: "Inter Display", "Inter", system-ui, sans-serif;
  --vm-text: "Inter", system-ui, sans-serif;
  --vm-mono: "JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace;

  /* Space: Radix Themes' scale. */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 24px;
  --space-6: 32px;
  --space-7: 40px;
  --space-8: 48px;
  --space-9: 64px;

  /* Radius: what sits inside a card, what is one, and a pill. */
  --radius-inset: 8px;
  --radius-card: 12px;
  --radius-sheet: 16px;
  --radius-full: 9999px;

  /* Type: the site's sizes. */
  --text-meta: 13px;
  --text-small: 14px;
  --text-label: 15px;
  --text-body: 17px;
  --text-title-small: 24px;
  --text-title: 28px;

  /* Every control is this tall: buttons, fields, provider buttons. */
  --control: 40px;

  /* The site's elevation for a surface: an edge and a contact shadow. */
  --shadow-surface:
    0 0 0 1px rgba(255, 255, 255, 0.07),
    0 1px 3px rgba(0, 0, 0, 0.3);
  /* Google's dark button, which GitHub's matches so neither outweighs
     the other (developers.google.com/identity/branding-guidelines). */
  --provider-fill: #131314;
  --provider-stroke: #8e918f;
  --provider-text: #e3e3e3;
  --invertocat: #ffffff;
  color-scheme: dark;
}

@media (prefers-color-scheme: light) {
  :root {
    --vm-ground: #ffffff;
    --vm-page: #f5f5f3;
    --vm-surface: #ffffff;
    --vm-well: #f5f5f3;
    --vm-line: rgba(0, 0, 0, 0.1);
    --vm-line-strong: rgba(0, 0, 0, 0.2);
    --vm-ink: #24221d;
    --vm-dim-text: #6f6e6a;
    --vm-between: #4a6b87;
    --vm-cue: #2577b6;
    --vm-attention: #b16200;

    --shadow-surface:
      0 0 0 1px rgba(0, 0, 0, 0.08),
      0 1px 3px rgba(0, 0, 0, 0.05);
    /* Google's light button. */
    --provider-fill: #ffffff;
    --provider-stroke: #747775;
    --provider-text: #1f1f1f;
    --invertocat: #000000;
    color-scheme: light;
  }
}

/* 2. Components the site has too, with its values */

*,
*::before,
*::after {
  box-sizing: border-box;
}
html {
  -webkit-text-size-adjust: 100%;
  text-size-adjust: 100%;
}
body {
  margin: 0;
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  align-items: center;
  background: var(--vm-page);
  color: var(--vm-ink);
  font: 400 var(--text-body) / 1.55 var(--vm-text);
  /* An address or a URL breaks rather than push the page sideways. */
  overflow-wrap: break-word;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
p,
h1,
h2,
ul {
  margin: 0;
}
a {
  color: var(--vm-cue);
  text-underline-offset: 3px;
}
:focus-visible {
  outline: 2px solid var(--vm-cue);
  outline-offset: 2px;
}
.vh {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.dim,
.unsaid {
  color: var(--vm-dim-text);
}

.button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-height: var(--control);
  margin: 0;
  padding: var(--space-2) 18px;
  border: 1px solid var(--vm-line-strong);
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--vm-ink);
  font: 600 var(--text-label) / 1.25 var(--vm-text);
  text-align: center;
  text-decoration: none;
  cursor: pointer;
}
.button:hover {
  border-color: var(--vm-dim-text);
}
.button.primary {
  background: var(--vm-ink);
  border-color: var(--vm-ink);
  color: var(--vm-ground);
}
.button.primary:hover {
  opacity: 0.9;
}

.badge {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 10px;
  border-radius: var(--radius-full);
  border: 1px solid var(--vm-line-strong);
  font-size: var(--text-meta);
  font-weight: 600;
  color: var(--vm-dim-text);
  white-space: nowrap;
}
.badge.attention {
  color: var(--vm-attention);
  border-color: color-mix(in oklab, var(--vm-attention) 45%, transparent);
}

.note {
  padding: 14px 18px;
  border-radius: var(--radius-inset);
  background: color-mix(in oklab, var(--vm-ink) 5%, transparent);
  font-size: var(--text-label);
}
.note.attention {
  background: color-mix(in oklab, var(--vm-attention) 10%, transparent);
  box-shadow: inset 0 0 0 1px
    color-mix(in oklab, var(--vm-attention) 35%, transparent);
}

/* 3. The pages' own parts */

/* The frame: the lockup, one card on the page, the links under it.
   The lockup and the card sit together in the middle of the height the
   footer leaves, with room around them: the two automatic margins share
   what is left above and below. */

.masthead {
  display: flex;
  justify-content: center;
  width: min(480px, calc(100% - 2 * var(--space-5)));
  margin-top: auto;
  padding: var(--space-8) 0 var(--space-7);
}
.lockup {
  display: block;
}
.card {
  width: min(480px, calc(100% - 2 * var(--space-5)));
  padding: var(--space-8);
  border-radius: var(--radius-sheet);
  background: var(--vm-surface);
  box-shadow: var(--shadow-surface);
}
.foot {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-2) var(--space-5);
  margin-top: auto;
  padding: var(--space-7) var(--space-5) var(--space-7);
  font-size: var(--text-meta);
  line-height: 1.4;
}
.foot a {
  color: var(--vm-dim-text);
  text-decoration: none;
}
.foot a:hover {
  color: var(--vm-ink);
  text-decoration: underline;
}

/* Type: one title, the words under it, and the small print. */

.title {
  font: 600 var(--text-title) / 1.2 var(--vm-display);
  letter-spacing: -0.012em;
  text-wrap: balance;
  overflow-wrap: anywhere;
}
.lede {
  margin-top: var(--space-4);
  color: var(--vm-dim-text);
}
.next {
  margin-top: var(--space-3);
}
.lede b,
.fine b {
  color: var(--vm-ink);
  font-weight: 600;
}
.fine {
  margin-top: var(--space-6);
  padding-top: var(--space-5);
  border-top: 1px solid var(--vm-line);
  font-size: var(--text-small);
  line-height: 1.5;
  color: var(--vm-dim-text);
}
/* Small print that follows small print, under the same rule. */
.fine + .fine {
  margin-top: var(--space-3);
  padding-top: 0;
  border-top: 0;
}
.icon {
  flex: none;
  display: block;
  width: 20px;
  height: 20px;
}
.m-word {
  fill: var(--vm-ink);
}
.m-between {
  fill: var(--vm-between);
}
.m-cue {
  fill: var(--vm-cue);
}

/* Actions: two side by side, or one across. */

.actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-3);
  margin-top: var(--space-6);
}
.actions.one {
  grid-template-columns: 1fr;
}
/* A button that reads as a link, inside a row: Switch account. */
.linkish {
  margin: calc(-1 * var(--space-1)) calc(-1 * var(--space-2));
  padding: var(--space-1) var(--space-2);
  border: 0;
  border-radius: var(--space-1);
  background: none;
  color: var(--vm-cue);
  font: 600 var(--text-small) / 20px var(--vm-text);
  white-space: nowrap;
  cursor: pointer;
}
.linkish:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

/* Sign-in's provider buttons, to Google's specification: 40 px tall,
   a 1 px stroke inside, the logo 12 px from the left edge and 10 px
   from the words, Google Sans Medium at 14/20, and pill-shaped as
   Google allows, like every button here. */

.providers {
  display: grid;
  gap: var(--space-3);
  margin-top: var(--space-7);
}
.provider {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: var(--control);
  padding: 9px calc(12px + 20px + 10px);
  border: 1px solid var(--provider-stroke);
  border-radius: var(--radius-full);
  background: var(--provider-fill);
  color: var(--provider-text);
  font: 500 14px / 20px "Google Sans", var(--vm-text);
  text-decoration: none;
}
.provider:hover {
  background: color-mix(in srgb, var(--provider-text) 8%, var(--provider-fill));
}
.provider:active {
  background: color-mix(in srgb, var(--provider-text) 12%, var(--provider-fill));
}
/* 12 px from the outer edge: the stroke's 1 px and 11. */
.provider .provider-logo {
  position: absolute;
  left: 11px;
  top: 50%;
  translate: 0 -50%;
  width: 20px;
  height: 20px;
}
.invertocat {
  fill: var(--invertocat);
}
.provider.plain {
  font-family: var(--vm-text);
}

/* Consent: the two parties, the app's credentials, who is signed in,
   what is granted, and the warning when the tokens stay on this
   computer. */

.parties {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-bottom: var(--space-5);
}
.party {
  display: grid;
  place-items: center;
  width: var(--space-8);
  height: var(--space-8);
  border-radius: var(--radius-card);
  background: var(--vm-surface);
  box-shadow: var(--shadow-surface);
  overflow: hidden;
}
.monogram {
  font: 600 var(--text-title-small) / 1 var(--vm-display);
  color: var(--vm-ink);
}
.joint {
  display: flex;
  gap: var(--space-1);
}
.joint i {
  width: var(--space-1);
  height: var(--space-1);
  border-radius: var(--radius-full);
  background: var(--vm-line-strong);
}
.credential {
  display: flex;
  gap: var(--space-2);
  align-items: flex-start;
  margin-top: var(--space-3);
  font-size: var(--text-small);
  line-height: 20px;
  color: var(--vm-dim-text);
}
.credential.verified .icon {
  color: var(--vm-ink);
}
.credential.unverified .icon {
  color: var(--vm-attention);
}
.credential b {
  color: var(--vm-ink);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.account {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-top: var(--space-5);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-inset);
  box-shadow: 0 0 0 1px var(--vm-line);
}
.avatar {
  flex: none;
  display: grid;
  place-items: center;
  width: var(--control);
  height: var(--control);
  border-radius: var(--radius-full);
  background: var(--vm-between);
  color: var(--vm-ground);
  font: 600 var(--text-label) / 1 var(--vm-text);
}
.who {
  flex: 1;
  min-width: 0;
  font-size: var(--text-small);
  line-height: 20px;
}
.who .line {
  display: block;
  overflow-wrap: break-word;
}
.who b {
  font-weight: 600;
}
.who .via {
  color: var(--vm-dim-text);
  white-space: nowrap;
}

.grants {
  margin-top: var(--space-5);
}
.grants h2 {
  margin-bottom: var(--space-3);
  font: 600 var(--text-label) / 20px var(--vm-text);
  overflow-wrap: anywhere;
}
.grants ul {
  display: grid;
  gap: var(--space-4);
  padding: 0;
  list-style: none;
}
.grants li {
  display: grid;
  grid-template-columns: 20px 1fr;
  gap: var(--space-3);
  font-size: var(--text-small);
  line-height: 20px;
}
.grants li .icon {
  color: var(--vm-dim-text);
}
.grants li b {
  display: block;
  font-size: var(--text-label);
  font-weight: 600;
}
.grants li span {
  display: block;
  color: var(--vm-dim-text);
}
.grants li.never {
  padding-top: var(--space-4);
  border-top: 1px solid var(--vm-line);
  color: var(--vm-dim-text);
}

/* The site's note, with an icon beside its words. */
.note.with-icon {
  display: grid;
  grid-template-columns: 20px 1fr;
  gap: var(--space-3);
  margin-top: var(--space-5);
  line-height: 1.45;
}
.note.attention .icon {
  color: var(--vm-attention);
}
.note b {
  display: block;
  font-weight: 600;
}
.note span {
  display: block;
  margin-top: var(--space-1);
  font-size: var(--text-small);
}
.destination {
  margin-top: var(--space-4);
  font-size: var(--text-meta);
  line-height: 1.5;
  text-align: center;
  color: var(--vm-dim-text);
}
.destination b {
  color: var(--vm-ink);
  font-weight: 600;
  overflow-wrap: anywhere;
}

/* A page's state: one icon in a ring, above its title. */

.state {
  display: grid;
  place-items: center;
  width: var(--space-8);
  height: var(--space-8);
  margin-bottom: var(--space-5);
  border-radius: var(--radius-full);
  box-shadow: 0 0 0 1px var(--vm-line-strong);
  color: var(--vm-ink);
}
.detail {
  margin-top: var(--space-5);
  font-size: var(--text-meta);
  color: var(--vm-dim-text);
}
.detail summary {
  width: fit-content;
  border-radius: var(--space-1);
  cursor: pointer;
}
.detail summary:hover {
  color: var(--vm-ink);
}
.detail code {
  display: block;
  margin-top: var(--space-3);
  padding: var(--space-3);
  border-radius: var(--radius-inset);
  background: var(--vm-well);
  box-shadow: inset 0 0 0 1px var(--vm-line);
  color: var(--vm-ink);
  font: 400 var(--text-meta) / 1.5 var(--vm-mono);
  font-variant-ligatures: none;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

/* The stand-in's form: the badge above its title, fields, a checkbox. */

.card > .badge {
  margin-bottom: var(--space-5);
}
.field {
  display: grid;
  gap: var(--space-2);
  margin-top: var(--space-5);
}
.field + .field {
  margin-top: var(--space-4);
}
.field label {
  font-size: var(--text-label);
  font-weight: 600;
  line-height: 20px;
}
.field input {
  width: 100%;
  min-height: var(--control);
  padding: 0 var(--space-3);
  border: 1px solid var(--vm-line-strong);
  border-radius: var(--radius-inset);
  background: var(--vm-page);
  color: var(--vm-ink);
  font: 400 var(--text-body) / 1.4 var(--vm-text);
}
.field input:hover {
  border-color: var(--vm-dim-text);
}
.check {
  display: grid;
  grid-template-columns: 20px 1fr;
  gap: var(--space-3);
  margin-top: var(--space-5);
  font-size: var(--text-small);
  line-height: 20px;
}
.check input {
  width: 18px;
  height: 18px;
  margin: 1px;
  accent-color: var(--vm-cue);
}
.check b {
  display: block;
  font-size: var(--text-label);
  font-weight: 600;
}
.check span span {
  display: block;
  color: var(--vm-dim-text);
}

/* A phone: the card's edges go, and the page is the card, its tone too. */

@media (max-width: 520px) {
  body {
    background: var(--vm-surface);
  }
  .masthead {
    justify-content: flex-start;
    width: 100%;
    margin-top: 0;
    padding: var(--space-5) var(--space-5) var(--space-4);
  }
  .card {
    width: 100%;
    padding: var(--space-4) var(--space-5) var(--space-2);
    border-radius: 0;
    background: transparent;
    box-shadow: none;
  }
  .title {
    font: 600 var(--text-title-small) / 1.25 var(--vm-text);
    letter-spacing: -0.01em;
  }
  .foot {
    justify-content: flex-start;
    width: 100%;
    padding: var(--space-6) var(--space-5);
  }
}

/* Narrower still, as at 400% zoom: two buttons stack. */

@media (max-width: 340px) {
  .actions {
    grid-template-columns: 1fr;
  }
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    transition: none !important;
    animation: none !important;
  }
}

@media (forced-colors: active) {
  .provider,
  .button,
  .account,
  .note,
  .card,
  .party,
  .state {
    border: 1px solid CanvasText;
  }
  .button.primary {
    border-width: 2px;
  }
}
`;
