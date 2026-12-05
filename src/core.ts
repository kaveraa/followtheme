export type Options = {
  attributes?: string[];
  classes?: (string | RegExp)[];
  inlineVars?: boolean;
  ignore?: (root: Element) => boolean;
  root?: HTMLElement;
};

type Resolved = {
  attributes: string[];
  classes: (string | RegExp)[];
  inlineVars: boolean;
  ignore?: (root: Element) => boolean;
  root?: HTMLElement;
};

const hasDocument = () => typeof document !== 'undefined';
const ATTR = /^[a-zA-Z_:][-\w:.]*$/;

let current: Resolved = { attributes: ['data-theme'], classes: ['dark', /^theme-/], inlineVars: true };

function validate(o: Options): void {
  for (const a of o.attributes ?? []) {
    if (typeof a !== 'string' || !ATTR.test(a)) throw new TypeError(`followtheme: invalid entry in options.attributes: ${String(a)}`);
  }
  for (const c of o.classes ?? []) {
    if (typeof c !== 'string' && !(c instanceof RegExp)) throw new TypeError(`followtheme: options.classes takes strings or RegExps, got ${String(c)}`);
  }
}

export function configure(options: Options): void {
  validate(options);
  current = { ...current, ...options };
}

function resolve(options?: Options): Resolved {
  if (!options) return current;
  validate(options);
  return { ...current, ...options };
}

function matchingClasses(el: Element, o: Resolved): string[] {
  return [...el.classList].filter((c) => o.classes.some((m) => (typeof m === 'string' ? m === c : c.search(m) >= 0)));
}

function inlineVars(el: Element): [string, string][] {
  const style = (el as HTMLElement).style;
  if (!style) return [];
  const out: [string, string][] = [];
  for (let i = 0; i < style.length; i++) {
    const n = style.item(i);
    if (n.startsWith('--')) out.push([n, style.getPropertyValue(n).trim()]);
  }
  return out;
}

const isRoot = (el: Element) => el === document.documentElement || el === document.body;

function isScope(el: Element, o: Resolved): boolean {
  if (isRoot(el)) return false;
  return o.attributes.some((a) => el.hasAttribute(a)) || matchingClasses(el, o).length > 0 || (o.inlineVars && inlineVars(el).length > 0);
}

function scopesOf(el: Element | null, o: Resolved): Element[] {
  const out: Element[] = [];
  for (let n = el; n && !isRoot(n); n = n.parentElement) if (isScope(n, o)) out.push(n);
  return out;
}

export function scopeOf(el: Element | null, options?: Options): Element | null {
  if (!hasDocument() || !el) return null;
  return scopesOf(el, resolve(options))[0] ?? null;
}

const MARK = 'data-followtheme';

type Kind = 'attrs' | 'classes' | 'vars';
type Wanted = Record<Kind, Map<string, string>>;
type Slot = { get(k: string): string | null; set(k: string, v: string): void; del(k: string): void };
type Mirror = { scopes: Element[]; owned: Record<Kind, string[]>; observer: MutationObserver | null };
const mirrors = new WeakMap<Element, Mirror>();
const noop = () => {};
const none = (): Wanted => ({ attrs: new Map(), classes: new Map(), vars: new Map() });

// nearest scope last, so it wins
function wanted(scopes: Element[], o: Resolved): Wanted {
  const w = none();
  for (const s of [...scopes].reverse()) {
    for (const a of o.attributes) {
      const v = s.getAttribute(a);
      if (v !== null) w.attrs.set(a, v);
    }
    for (const c of matchingClasses(s, o)) w.classes.set(c, c);
    if (o.inlineVars) for (const [n, v] of inlineVars(s)) w.vars.set(n, v);
  }
  return w;
}

function slots(root: Element): Record<Kind, Slot> {
  const style = (root as HTMLElement).style;
  return {
    attrs: { get: (k) => root.getAttribute(k), set: (k, v) => root.setAttribute(k, v), del: (k) => root.removeAttribute(k) },
    classes: { get: (k) => (root.classList.contains(k) ? k : null), set: (k) => root.classList.add(k), del: (k) => root.classList.remove(k) },
    vars: { get: (k) => style?.getPropertyValue(k).trim() || null, set: (k, v) => style?.setProperty(k, v), del: (k) => style?.removeProperty(k) },
  };
}

// Writes only what differs, so mutations on the root do not loop, and takes
// nothing the root carried on its own.
function sync(root: Element, m: Mirror, w: Wanted): void {
  const s = slots(root);
  for (const k of ['attrs', 'classes', 'vars'] as const) {
    for (const key of m.owned[k]) if (!w[k].has(key)) s[k].del(key);
    const owned = m.owned[k].filter((key) => w[k].has(key));
    for (const [key, v] of w[k]) {
      if (!owned.includes(key)) {
        if (s[k].get(key) !== null) continue;
        owned.push(key);
      }
      if (s[k].get(key) !== v) s[k].set(key, v);
    }
    m.owned[k] = owned;
  }
}

function release(root: Element): void {
  const m = mirrors.get(root);
  if (!m) return;
  m.observer?.disconnect();
  sync(root, m, none());
  root.removeAttribute(MARK);
  mirrors.delete(root);
}

export function apply(root: Element, origin: Element | null, options?: Options): () => void {
  if (!hasDocument()) return noop;
  const o = resolve(options);
  release(root);
  const scopes = scopesOf(origin, o);
  if (!scopes.length || scopeOf(root.parentElement, o)) return noop;
  const m: Mirror = { scopes, owned: { attrs: [], classes: [], vars: [] }, observer: null };
  sync(root, m, wanted(scopes, o));
  root.setAttribute(MARK, '');
  m.observer = new MutationObserver(() => {
    try {
      sync(root, m, wanted(scopes, o));
    } catch {
      // one root failing must not stop the others
    }
  });
  // the root too: a framework rewriting its class or style wipes the mirror
  for (const el of [...scopes, root]) m.observer.observe(el, { attributes: true, attributeFilter: [...o.attributes, 'class', 'style'] });
  mirrors.set(root, m);
  return () => release(root);
}

const EXCLUDED = /^(script|style|link|template)$/i;
let active: (() => void) | null = null;
let owners = 0;

function begin(o: Resolved): () => void {
  const container = o.root ?? document.body;
  const roots = new Set<Element>();
  const history: { target: Element; at: number }[] = [];
  const remember = (e: Event) => {
    if (!(e.target instanceof Element)) return;
    history.unshift({ target: e.target, at: performance.now() });
    history.length = Math.min(history.length, 3);
  };
  const events = ['pointerdown', 'keydown', 'focusin'] as const;
  for (const t of events) document.addEventListener(t, remember, true);

  // The origin is the most recent interaction that is not inside the new root and
  // happened within the last second. The callback runs after the library may have
  // moved focus into the root, and focus left on an old trigger must not count.
  const origin = (root: Element): Element | null => {
    const now = performance.now();
    return history.find((h) => now - h.at < 1000 && !root.contains(h.target))?.target ?? null;
  };
  const excluded = (el: Element) => EXCLUDED.test(el.tagName) || el.hasAttribute(MARK) || (o.ignore?.(el) ?? false);

  const observer = new MutationObserver((records) => {
    for (const r of records) {
      for (const n of r.addedNodes) {
        if (!(n instanceof Element)) continue;
        try {
          if (!excluded(n)) apply(n, origin(n), o);
        } catch {
          // keep going for the other roots
        }
        if (mirrors.has(n)) roots.add(n);
      }
      for (const n of r.removedNodes) if (n instanceof Element && roots.delete(n)) release(n);
    }
  });
  observer.observe(container, { childList: true });

  return () => {
    observer.disconnect();
    for (const t of events) document.removeEventListener(t, remember, true);
    for (const r of roots) release(r);
    roots.clear();
  };
}

export function start(options?: Options): () => void {
  if (!hasDocument()) return noop;
  active ??= begin(resolve(options));
  owners++;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (--owners === 0) {
      active?.();
      active = null;
    }
  };
}
