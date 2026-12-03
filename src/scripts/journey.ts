/**
 * The scroll-through journey at the top of the page.
 *
 * One number drives everything: how far the reader has scrolled through the
 * section, expressed in stops (0 = the opening view, 1 = the first stop …).
 * From it come the camera position over the branch graph, how much of each
 * line is drawn, how far each drawing has played, and which caption shows.
 *
 * Rules it follows, the same as motion.ts:
 *  - Without this script every caption is still on the page in order (see the
 *    `.no-js` rules in Journey.astro).
 *  - With reduced motion the camera cuts from stop to stop instead of
 *    travelling, and each drawing is shown finished.
 *  - Nothing is computed in the scroll handler; it only asks for a frame.
 */

type Key = { x: number; y: number; z: number; ax: number; ay: number; far?: boolean };

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const smooth = (v: number) => v * v * (3 - 2 * v);

/** Share of each stop spent holding still before the camera moves on. */
const HOLD = 0.5;
/** Point within a stop at which the caption hands over to the next one. */
const HANDOVER = 0.72;

export function initJourney() {
  const root = document.querySelector<HTMLElement>('[data-journey]');
  const pin = root?.querySelector<HTMLElement>('.journey-pin');
  const world = root?.querySelector<SVGGElement>('[data-world]');
  if (!root || !pin || !world) return;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  const beats = Array.from(root.querySelectorAll<HTMLElement>('[data-beat]'));
  const count = beats.length;
  const last = count - 1;

  const stations = Array.from(root.querySelectorAll<SVGGElement>('[data-station]')).map((el) => ({
    el,
    index: Number(el.dataset.station),
    fx: Number(el.dataset.fx),
    fy: Number(el.dataset.fy),
    u: -1,
  }));

  /** Scenes between stops, which play over a stretch of the journey. */
  const spans = Array.from(root.querySelectorAll<SVGGElement>('[data-span]')).map((el) => {
    const [from, to] = (el.dataset.span ?? '0,1').split(',').map(Number);
    return { el, from, to, u: -1 };
  });

  const draws = Array.from(root.querySelectorAll<SVGPathElement>('[data-draw]')).map((el) => {
    const [from, to, eased] = (el.dataset.draw ?? '0,1').split(',').map(Number);
    return { el, from, to, eased: Boolean(eased), shown: -1 };
  });

  const commits = Array.from(root.querySelectorAll<SVGGElement>('[data-commit]')).map((el) => ({
    el,
    index: Number(el.dataset.commit),
  }));

  const counters = Array.from(root.querySelectorAll<SVGTextElement>('[data-counter]')).map((el) => ({
    el,
    station: Number(el.dataset.counterStation),
    target: Number(el.dataset.counter),
    prefix: el.dataset.prefix ?? '',
    suffix: el.dataset.suffix ?? '',
    shown: '',
  }));

  const ticks = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-tick]'));
  const label = root.querySelector<HTMLElement>('[data-journey-label]');
  const walker = root.querySelector<HTMLElement>('[data-walker]');
  let walkedTo = 0;
  let walkTimer = 0;

  const [ovX, ovY, ovW, ovH] = (root.dataset.overview ?? '0,0,1,1').split(',').map(Number);
  const [frameW, frameH] = (root.dataset.frame ?? '500,540').split(',').map(Number);

  let keys: Key[] = [];
  let top = 0;
  let range = 1;
  let target = 0;
  let current = 0;
  let active = -1;
  let running = false;

  /** Where the camera rests for each stop, for the current window size. */
  const layout = () => {
    const width = pin.clientWidth;
    const height = pin.clientHeight;
    const wide = width >= 900;
    const nav = 72;

    const overview: Key = wide
      ? {
          far: true,
          x: ovX,
          y: ovY,
          z: Math.min((width * 0.5) / ovW, (height * 0.72) / ovH),
          ax: width * 0.72,
          ay: height * 0.53,
        }
      : {
          far: true,
          x: ovX,
          y: ovY,
          z: Math.min((width * 0.92) / ovW, (height * 0.2) / ovH),
          ax: width * 0.5,
          ay: nav + height * 0.12,
        };

    const zoom = wide
      ? Math.min((height * 0.74) / frameH, (width * 0.46) / frameW)
      : Math.min((height * 0.45) / frameH, (width * 0.92) / frameW);
    const ax = wide ? width * 0.7 : width * 0.5;
    const ay = wide ? height * 0.52 : nav + height * 0.235;

    keys = beats.map((beat, i) => {
      const station = stations.find((s) => s.index === i);
      if (station) return { x: station.fx, y: station.fy, z: zoom, ax, ay };
      // A caption with no drawing can still say where the camera should rest:
      // a point on the graph and how close to stand.
      if (beat.dataset.cam) {
        const [x, y, closeness] = beat.dataset.cam.split(',').map(Number);
        return { x, y, z: zoom * closeness, ax, ay };
      }
      return overview;
    });

    top = root.getBoundingClientRect().top + window.scrollY;
    range = Math.max(1, root.offsetHeight - height);
  };

  const readScroll = () => clamp((window.scrollY - top) / range) * count;

  const activeAt = (p: number) => {
    const i = Math.min(last, Math.floor(p));
    return p - i < HANDOVER ? i : Math.min(last, i + 1);
  };

  const render = (p: number) => {
    const i = Math.min(last, Math.floor(p));
    const f = clamp(p - i);
    const a = keys[i];
    const b = keys[Math.min(last, i + 1)];
    const e = smooth(clamp((f - HOLD) / (1 - HOLD)));

    let z = a.z * Math.pow(b.z / a.z, e);
    // Travelling between two close-ups, pull back so the line the camera is
    // following stays in view: a little for the next stop along, a lot for a
    // trip across the whole graph.
    if (!a.far && !b.far && a !== b) {
      const distance = Math.hypot(b.x - a.x, b.y - a.y);
      const pull = clamp((distance / 5200) * 0.76, 0.2, 0.76);
      z *= 1 - pull * Math.sin(Math.PI * e);
    }

    const x = a.x + (b.x - a.x) * e;
    const y = a.y + (b.y - a.y) * e;
    const ax = a.ax + (b.ax - a.ax) * e;
    const ay = a.ay + (b.ay - a.ay) * e;

    const tx = ax - z * x;
    const ty = ay - z * y;
    world.setAttribute('transform', `translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${z.toFixed(4)})`);
    // The dotted backdrop drifts at a fraction of the camera's speed.
    root.style.setProperty('--gx', `${(tx * 0.12).toFixed(1)}px`);
    root.style.setProperty('--gy', `${(ty * 0.12).toFixed(1)}px`);
    // Lines and stop markers keep a readable size however far out the camera is.
    world.style.setProperty('--inv', (1 / z).toFixed(3));
    world.style.setProperty('--dk', Math.max(1, 0.34 / z).toFixed(3));
    root.classList.toggle('is-far', z < 0.42);
    // The caption's backing is only dropped for the map views.
    const map = a.far && b.far ? 1 : a.far ? 1 - e : b.far ? e : 0;
    root.style.setProperty('--scrim', (1 - map).toFixed(3));
    root.classList.toggle('is-now', p >= last - 0.15);

    // The opening view shows every drawing finished, as a map of what's ahead;
    // they clear as the reader sets off and replay on arrival.
    const preview = 1 - clamp((p - 0.3) / 0.3);
    const finale = clamp((p - (last - 0.4)) / 0.4);

    for (const station of stations) {
      // Reduced motion: a drawing is either not reached yet or shown finished.
      const arrival = reduced.matches
        ? Number(p >= station.index)
        : clamp((p - (station.index - 0.15)) / 0.4);
      const u = Math.max(arrival, preview, finale);
      const rounded = Math.round(u * 500) / 500;
      if (rounded !== station.u) {
        station.u = rounded;
        station.el.style.setProperty('--u', String(rounded));
      }
      station.el.classList.toggle('is-on', p >= station.index - 0.3 || finale > 0);
    }

    for (const span of spans) {
      const played = reduced.matches ? Number(p >= span.from) : clamp((p - span.from) / (span.to - span.from));
      const u = Math.round(Math.max(played, preview, finale) * 500) / 500;
      if (u !== span.u) {
        span.u = u;
        span.el.style.setProperty('--u', String(u));
      }
      span.el.classList.toggle('is-on', p >= span.from - 0.3 || finale > 0);
    }

    for (const counter of counters) {
      const station = stations.find((s) => s.index === counter.station);
      const value = Math.round(counter.target * smooth(clamp((station?.u ?? 1) / 0.8)));
      const text = `${counter.prefix}${value.toLocaleString('en-GB')}${counter.suffix}`;
      if (text !== counter.shown) {
        counter.shown = text;
        counter.el.textContent = text;
      }
    }

    for (const draw of draws) {
      const linear = clamp((p - draw.from) / (draw.to - draw.from));
      const shown = Math.round((draw.eased ? smooth(linear) : linear) * 1000) / 1000;
      if (shown === draw.shown) continue;
      draw.shown = shown;
      draw.el.style.strokeDashoffset = String(1 - shown);
      draw.el.style.visibility = shown > 0 ? 'visible' : 'hidden';
    }

    for (const commit of commits) {
      commit.el.classList.toggle('is-on', p >= commit.index - 0.02);
    }

    // The figure on the progress marks: it stands on the mark for the stop
    // being read, and walks while the page is moving.
    if (walker && ticks.length > 0) {
      const at = Math.round(((p + 0.5) / ticks.length) * 2000) / 2000;
      if (at !== walkedTo) {
        walker.style.setProperty('--walk', String(at));
        walker.classList.toggle('is-back', at < walkedTo);
        walker.classList.add('is-walking');
        walkedTo = at;
        window.clearTimeout(walkTimer);
        walkTimer = window.setTimeout(() => walker.classList.remove('is-walking'), 180);
      }
    }

    const next = activeAt(p);
    if (next !== active) {
      active = next;
      beats.forEach((beat, index) => beat.classList.toggle('is-on', index === active));
      ticks.forEach((tick, index) => {
        tick.classList.toggle('is-current', index === active);
        tick.classList.toggle('is-done', index < active);
        if (index === active) tick.setAttribute('aria-current', 'step');
        else tick.removeAttribute('aria-current');
      });
      if (label) label.textContent = beats[active].dataset.when ?? '';
      // The backdrop glow takes the colour of the stop on screen.
      root.style.setProperty('--c-now', beats[active].dataset.hue ?? 'var(--accent)');
    }
  };

  const frame = () => {
    // Reduced motion: no travel, the camera rests on whichever stop is active.
    const goal = reduced.matches ? activeAt(target) : target;
    const gap = goal - current;

    if (reduced.matches || Math.abs(gap) < 0.0008) current = goal;
    else current += gap * 0.2;

    render(current);

    if (current === goal) {
      running = false;
      return;
    }
    requestAnimationFrame(frame);
  };

  const request = () => {
    target = readScroll();
    if (running) return;
    running = true;
    requestAnimationFrame(frame);
  };

  const scrollToBeat = (index: number) => {
    window.scrollTo({
      top: top + (range * (index + 0.25)) / count,
      behavior: reduced.matches ? 'auto' : 'smooth',
    });
  };

  ticks.forEach((tick, index) => tick.addEventListener('click', () => scrollToBeat(index)));

  // A caption that isn't showing is still in the reading order. If the
  // keyboard lands on a link inside one, bring that stop into view.
  beats.forEach((beat, index) => {
    beat.addEventListener('focusin', () => {
      if (index !== active) scrollToBeat(index);
    });
  });

  const relayout = () => {
    layout();
    target = readScroll();
    current = reduced.matches ? activeAt(target) : target;
    render(current);
  };

  window.addEventListener('scroll', request, { passive: true });
  window.addEventListener('resize', relayout, { passive: true });
  window.addEventListener('load', relayout);
  document.fonts?.ready.then(relayout);
  reduced.addEventListener('change', relayout);

  relayout();
  root.classList.add('is-ready');
}
