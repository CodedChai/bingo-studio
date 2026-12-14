const viewportProperties = [
  '--dialog-center-x', '--dialog-center-y',
  '--dialog-viewport-width', '--dialog-viewport-height',
];

// Longhands avoid overwriting an independently specified overflow axis.
const overflowLock: Record<string, string> = {
  'overflow-x': 'hidden', 'overflow-y': 'hidden',
  'overscroll-behavior-x': 'none', 'overscroll-behavior-y': 'none',
};

function snapshot(style: CSSStyleDeclaration, names: string[]): () => void {
  const saved = names.map(name => [name, style.getPropertyValue(name), style.getPropertyPriority(name)] as const);
  return () => {
    for (const [name, value, priority] of saved) {
      if (value) style.setProperty(name, value, priority);
      else style.removeProperty(name);
    }
  };
}

function setStyles(style: CSSStyleDeclaration, values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) style.setProperty(name, value, 'important');
}

/**
 * Mount once after document.body exists. Native open attributes are the source
 * of truth (modeless open dialogs are conservatively locked as well).
 * sync() is optional; dispose() is idempotent and restores owned inline styles.
 */
interface ScrollLock { x: number; y: number; restoreBody: () => void; restoreRoot: () => void }
type EventSource = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;
export function mountDialogViewport({ window = globalThis.window, document = globalThis.document }: { window?: Window & typeof globalThis; document?: Document } = {}): { sync(): void; dispose(): void } {
  const root = document.documentElement;
  const body = document.body;
  const viewport = window.visualViewport;
  const restoreVariables = snapshot(root.style, viewportProperties);
  const addedClasses = new Set<HTMLDialogElement>();
  const removers: (() => void)[] = [];
  let previousOpen = new Set<HTMLDialogElement>();
  let lock: ScrollLock | null = null;
  let releaseTimer: number | null = null;
  let queued = false;
  let disposed = false;
  let printing = false;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function listen(target: EventSource, type: string, callback: (event: any) => void, options?: boolean | AddEventListenerOptions) {
    target.addEventListener(type, callback, options);
    removers.push(() => target.removeEventListener(type, callback, options));
  }

  function geometry() {
    if (disposed) return;
    const valid = !!viewport && Number.isFinite(viewport.width) && viewport.width > 0 &&
      Number.isFinite(viewport.height) && viewport.height > 0 &&
      Number.isFinite(viewport.offsetLeft) && Number.isFinite(viewport.offsetTop);
    const positive = (...values: number[]) => values.find(value => Number.isFinite(value) && value > 0) ?? 1;
    const width = valid ? viewport!.width : positive(window.innerWidth, root.clientWidth);
    const height = valid ? viewport!.height : positive(window.innerHeight, root.clientHeight);
    const values = [
      (valid ? viewport!.offsetLeft : 0) + width / 2,
      (valid ? viewport!.offsetTop : 0) + height / 2,
      width, height,
    ];
    viewportProperties.forEach((name, index) => root.style.setProperty(name, `${values[index]}px`));
  }

  function applyLockStyles() {
    if (!lock) return;
    // Keep the original scroll snapshot throughout native print preview. Fixed
    // negative offsets must not become part of the printed document layout.
    const overflow = printing ? {
      'overflow-x':'visible', 'overflow-y':'visible',
      'overscroll-behavior-x':'auto', 'overscroll-behavior-y':'auto',
    } : overflowLock;
    setStyles(body.style, {
      position:printing?'static':'fixed',
      top:printing?'auto':`${-lock.y}px`, left:printing?'auto':`${-lock.x}px`,
      width:'100%', ...overflow,
    });
    setStyles(root.style, overflow);
  }

  function acquireLock() {
    if (lock) return;
    const x = Number.isFinite(window.scrollX) ? window.scrollX : 0;
    const y = Number.isFinite(window.scrollY) ? window.scrollY : 0;
    const bodyValues = {
      position: 'fixed', top: `${-y}px`, left: `${-x}px`, width: '100%', ...overflowLock,
    };
    lock = {
      x, y,
      restoreBody: snapshot(body.style, Object.keys(bodyValues)),
      restoreRoot: snapshot(root.style, Object.keys(overflowLock)),
    };
    applyLockStyles();
  }

  function releaseLock() {
    if (!lock) return;
    const saved = lock;
    lock = null;
    saved.restoreBody();
    saved.restoreRoot();
    // Explicit instant behavior also handles pages with scroll-behavior:smooth.
    window.scrollTo({ left: saved.x, top: saved.y, behavior: 'instant' });
  }

  function blurClosingInput(dialog: HTMLDialogElement) {
    const active = document.activeElement as HTMLElement | null;
    if (active && active.closest?.('dialog') === dialog &&
        (active.matches('input, textarea, select') || active.isContentEditable)) active.blur();
  }

  function reconcile() {
    if (disposed) return;
    const dialogs = [...document.querySelectorAll('dialog')];
    for (const dialog of dialogs) {
      if (!dialog.classList.contains('viewport-dialog')) {
        dialog.classList.add('viewport-dialog');
        addedClasses.add(dialog);
      }
    }
    const open = new Set(dialogs.filter(dialog => dialog.open));
    for (const dialog of previousOpen) if (!open.has(dialog)) blurClosingInput(dialog);
    previousOpen = open;
    if (open.size) {
      if (releaseTimer !== null) window.clearTimeout(releaseTimer);
      releaseTimer = null;
      acquireLock();
    } else if (lock && releaseTimer === null) {
      // Let synchronous and microtask close→showModal handoffs settle, including
      // browsers that deliver native close after the new dialog gained focus.
      releaseTimer = window.setTimeout(() => {
        releaseTimer = null;
        if (disposed) return;
        if (document.querySelectorAll('dialog[open]').length) reconcile();
        else releaseLock();
      }, 0);
    }
  }

  function scheduleSync() {
    if (queued || disposed) return;
    queued = true;
    // Call through window: native callbacks must retain their receiver.
    window.queueMicrotask(() => {
      queued = false;
      if (!disposed) sync();
    });
  }

  function sync() {
    geometry();
    reconcile();
  }

  function onBeforeToggle(event: ToggleEvent & { target: HTMLDialogElement | null }) {
    if (event.target?.tagName !== 'DIALOG') return;
    if (event.newState === 'closed') blurClosingInput(event.target);
    // Capture scroll before native autofocus can move the background page.
    if (event.newState === 'open') acquireLock();
    scheduleSync();
  }

  function onClose(event: Event & { target: HTMLDialogElement | null }) {
    if (event.target?.tagName !== 'DIALOG') return;
    // Ignore a delayed close event if that same dialog has already reopened.
    if (!event.target.open) blurClosingInput(event.target);
    scheduleSync();
  }

  function onTouchMove(event: TouchEvent) {
    if (!lock || !event.cancelable) return;
    const target = event.target as Element | null;
    const dialog = target?.closest?.('dialog');
    if (dialog?.open) {
      // A backdrop event targets the dialog, too. Only suppress it when its
      // coordinates fall outside the dialog; its padding may scroll internally.
      if (event.target !== dialog) return;
      const point = event.touches?.[0];
      const rect = dialog.getBoundingClientRect();
      if (!point || (point.clientX >= rect.left && point.clientX <= rect.right &&
          point.clientY >= rect.top && point.clientY <= rect.bottom)) return;
    }
    event.preventDefault();
  }

  listen(window, 'resize', geometry);
  listen(window, 'beforeprint', () => { printing=true; applyLockStyles(); });
  listen(window, 'afterprint', () => { printing=false; applyLockStyles(); geometry(); });
  if (viewport) {
    listen(viewport, 'resize', geometry);
    listen(viewport, 'scroll', geometry);
  }
  listen(document, 'beforetoggle', onBeforeToggle, true);
  listen(document, 'close', onClose, true);
  listen(document, 'touchmove', onTouchMove, { capture: true, passive: false });
  const observer = new window.MutationObserver(reconcile);
  observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
  sync();

  function dispose() {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    for (const remove of removers) remove();
    if (releaseTimer !== null) window.clearTimeout(releaseTimer);
    releaseTimer = null;
    releaseLock();
    restoreVariables();
    for (const dialog of addedClasses) dialog.classList.remove('viewport-dialog');
    addedClasses.clear();
    previousOpen.clear();
  }

  return { sync, dispose };
}
