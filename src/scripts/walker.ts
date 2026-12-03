/**
 * Moves the small figure with the dog along a row of progress marks.
 *
 * Both rows use it: the journey's stops and the section trail below it. The
 * figure walks while its place is changing, and the dog sits once it has
 * stood still for a moment.
 */

const WALK_MS = 180;
const SIT_MS = 1400;

type State = { at: number; walking: number; sitting: number };
const states = new WeakMap<HTMLElement, State>();

/** `at` is how far along the row the figure stands, from 0 to 1. */
export function walkTo(walker: HTMLElement, at: number) {
  const rounded = Math.round(at * 2000) / 2000;
  let state = states.get(walker);

  if (!state) {
    // First placement: stand there, no walk.
    state = { at: rounded, walking: 0, sitting: 0 };
    states.set(walker, state);
    walker.style.setProperty('--walk', String(rounded));
    state.sitting = window.setTimeout(() => walker.classList.add('is-idle'), SIT_MS);
    return;
  }

  if (rounded === state.at) return;

  walker.style.setProperty('--walk', String(rounded));
  walker.classList.toggle('is-back', rounded < state.at);
  walker.classList.add('is-walking');
  walker.classList.remove('is-idle');
  state.at = rounded;

  window.clearTimeout(state.walking);
  window.clearTimeout(state.sitting);
  state.walking = window.setTimeout(() => walker.classList.remove('is-walking'), WALK_MS);
  state.sitting = window.setTimeout(() => walker.classList.add('is-idle'), SIT_MS);
}
