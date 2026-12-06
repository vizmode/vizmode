/**
 * The policy browsers apply to pages: sound starts suspended, and
 * resumes only once the page has had a real user gesture. Chrome under
 * automation lets audio run from the start, whatever the flags, and
 * reports a user activation before any click, so the page gets the
 * policy from this script instead, which counts gestures itself. Added
 * with `addInitScript`, it runs in every frame on its own, as user
 * activation is each frame's own: a view in the conversation has had
 * no gesture of its own however many the page around it has.
 */
export function autoplayPolicy(): void {
  let gestured = false;
  for (const kind of ["pointerdown", "keydown"]) {
    window.addEventListener(kind, () => (gestured = true), true);
  }
  window.AudioContext = class extends window.AudioContext {
    constructor(options?: AudioContextOptions) {
      super(options);
      void this.suspend();
    }

    override resume(): Promise<void> {
      return gestured ? super.resume() : Promise.resolve();
    }
  };
}
