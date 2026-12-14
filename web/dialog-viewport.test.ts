import test from 'node:test';
import assert from 'node:assert/strict';
import { mountDialogViewport } from './dialog-viewport.ts';

// Small platform doubles: styles, event targets, the native open attribute,
// MutationObserver delivery, and timers. No application/editor state is modeled.
class Style {
  values = new Map();
  getPropertyValue(name) { return this.values.get(name)?.[0] ?? ''; }
  getPropertyPriority(name) { return this.values.get(name)?.[1] ?? ''; }
  setProperty(name, value, priority = '') { this.values.set(name, [String(value), priority]); }
  removeProperty(name) { const old = this.getPropertyValue(name); this.values.delete(name); return old; }
}

// Doubles carry whatever platform fields a test assigns.
class Target {
  [key: string]: any;
  listeners = new Map();
  addEventListener(type, listener, options) {
    assert.ok(this instanceof Target, 'native event receiver is retained');
    const entries = this.listeners.get(type) ?? [];
    entries.push({ listener, options });
    this.listeners.set(type, entries);
  }
  removeEventListener(type, listener, options) {
    assert.ok(this instanceof Target, 'native event receiver is retained');
    const capture = value => typeof value === 'boolean' ? value : !!value?.capture;
    this.listeners.set(type, (this.listeners.get(type) ?? []).filter(entry =>
      entry.listener !== listener || capture(entry.options) !== capture(options)));
  }
  emit(type, event: any = {}) {
    event.type = type;
    event.target ??= this;
    for (const { listener } of this.listeners.get(type) ?? []) listener.call(this, event);
  }
  listenerCount() { return [...this.listeners.values()].reduce((sum, entries) => sum + entries.length, 0); }
}

class Element extends Target {
  style = new Style();
  classes = new Set();
  classList = {
    contains: name => this.classes.has(name),
    add: name => this.classes.add(name),
    remove: name => this.classes.delete(name),
  };
  constructor(tagName, parent = null) {
    super();
    this.tagName = tagName.toUpperCase();
    this.parentElement = parent;
    this.open = false;
  }
  contains(node) {
    for (; node; node = node.parentElement) if (node === this) return true;
    return false;
  }
  matches(selector) {
    return selector.split(',').some(part => {
      part = part.trim();
      if (part === ':modal' || part === 'dialog[open]') return this.tagName === 'DIALOG' && this.open;
      if (part === '[contenteditable]') return !!this.isContentEditable;
      return this.tagName.toLowerCase() === part;
    });
  }
  closest(selector) {
    for (let node = this; node; node = node.parentElement) if (node.matches(selector)) return node;
    return null;
  }
}

function fixture({ viewport = true } = {}) {
  const window = new Target();
  const document = new Target();
  const root = document.documentElement = new Element('html');
  const body = document.body = new Element('body', root);
  document.activeElement = body;
  const dialogs = [];
  document.querySelectorAll = selector => dialogs.filter(dialog =>
    dialog.isConnected && (selector === 'dialog' || dialog.matches(selector)));
  window.innerWidth = 390;
  window.innerHeight = 844;
  window.scrollX = 23;
  window.scrollY = 672;
  const scrollCalls = [];
  window.scrollTo = function (...args) {
    assert.equal(this, window);
    scrollCalls.push(args);
    if (typeof args[0] === 'object') {
      this.scrollX = args[0].left;
      this.scrollY = args[0].top;
    } else [this.scrollX, this.scrollY] = args;
  };
  window.queueMicrotask = function (callback) { assert.equal(this, window); queueMicrotask(callback); };
  const timers = new Map();
  let timerId = 0;
  window.setTimeout = function (callback) { assert.equal(this, window); timers.set(++timerId, callback); return timerId; };
  window.clearTimeout = function (id) { assert.equal(this, window); timers.delete(id); };
  const observers = [];
  window.MutationObserver = class {
    [key: string]: any;
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe(target, options) {
      assert.equal(target, root);
      assert.equal(options.subtree, true);
      assert.equal(options.childList, true);
      assert.equal(options.attributes, true);
      assert.ok(options.attributeFilter.includes('open'));
      this.connected = true;
    }
    disconnect() { this.connected = false; }
  };
  if (viewport) window.visualViewport = Object.assign(new Target(), {
    offsetLeft: 12, offsetTop: 140, width: 360, height: 320,
  });
  function dialog({ open = false, managed = false } = {}) {
    const element = new Element('dialog', body);
    Object.assign(element, { open, isConnected: true });
    if (managed) element.classList.add('viewport-dialog');
    dialogs.push(element);
    return element;
  }
  function input(parent, tag = 'textarea') {
    const element = new Element(tag, parent);
    element.blurCount = 0;
    element.blur = function () {
      assert.equal(this, element);
      this.blurCount++;
      if (document.activeElement === this) document.activeElement = body;
    };
    return element;
  }
  function setOpen(element, open, beforetoggle = true) {
    if (beforetoggle) document.emit('beforetoggle', {
      target: element, oldState: element.open ? 'open' : 'closed', newState: open ? 'open' : 'closed',
    });
    element.open = open;
  }
  async function mutations() {
    for (const observer of observers) if (observer.connected) observer.callback([{ type: 'attributes', attributeName: 'open' }]);
    await Promise.resolve();
  }
  async function settle() {
    await mutations();
    for (const [id, callback] of [...timers]) { timers.delete(id); callback(); }
    await Promise.resolve();
  }
  return { window, document, root, body, dialog, input, setOpen, mutations, settle, scrollCalls, observers, timers,
    mount: () => mountDialogViewport({ window: window as any, document: document as any }) };
}

const value = (element, name) => element.style.getPropertyValue(name);
const styles = element => [...element.style.values].sort(([a], [b]) => a.localeCompare(b));

test('publishes visual viewport offsets and dimensions and manages existing and added dialogs', async () => {
  const f = fixture();
  const first = f.dialog();
  const controller = f.mount();
  assert.equal(value(f.root, '--dialog-center-x'), '192px');
  assert.equal(value(f.root, '--dialog-center-y'), '300px');
  assert.equal(value(f.root, '--dialog-viewport-width'), '360px');
  assert.equal(value(f.root, '--dialog-viewport-height'), '320px');
  assert.ok(first.classList.contains('viewport-dialog'));
  const added = f.dialog({ open: true });
  await f.mutations();
  assert.ok(added.classList.contains('viewport-dialog'));
  assert.equal(value(f.body, 'position'), 'fixed');
  controller.dispose();
});

test('visual viewport resize and scroll update geometry without touching focus or releasing the lock', async () => {
  const f = fixture();
  const dialog = f.dialog({ open: true });
  const input = f.input(dialog);
  f.document.activeElement = input;
  const controller = f.mount();
  Object.assign(f.window.visualViewport, { height: 260, offsetTop: 180 });
  f.window.visualViewport.emit('resize');
  assert.equal(value(f.root, '--dialog-center-y'), '310px');
  Object.assign(f.window.visualViewport, { offsetLeft: 20, offsetTop: 220 });
  f.window.visualViewport.emit('scroll');
  assert.equal(value(f.root, '--dialog-center-x'), '200px');
  assert.equal(value(f.root, '--dialog-center-y'), '350px');
  assert.equal(value(f.body, 'top'), '-672px');
  assert.equal(input.blurCount, 0);
  assert.equal(f.scrollCalls.length, 0);
  controller.dispose();
});

test('window resize supplies layout dimensions when visualViewport is absent', () => {
  const f = fixture({ viewport: false });
  const controller = f.mount();
  assert.equal(value(f.root, '--dialog-center-y'), '422px');
  f.window.innerHeight = 400;
  f.window.emit('resize');
  assert.equal(value(f.root, '--dialog-center-y'), '200px');
  assert.equal(value(f.root, '--dialog-viewport-height'), '400px');
  controller.dispose();
});

test('invalid visual geometry falls back without emitting NaN, Infinity or nonpositive sizes', () => {
  for (const broken of [{ width: 0 }, { height: -1 }, { width: NaN }, { height: Infinity },
    { offsetTop: NaN }, { offsetLeft: Infinity }, { width: undefined }]) {
    const f = fixture();
    Object.assign(f.window.visualViewport, broken);
    const controller = f.mount();
    assert.equal(value(f.root, '--dialog-viewport-width'), '390px');
    assert.equal(value(f.root, '--dialog-viewport-height'), '844px');
    assert.equal(value(f.root, '--dialog-center-x'), '195px');
    assert.equal(value(f.root, '--dialog-center-y'), '422px');
    controller.dispose();
  }
});

test('beforetoggle and mutation fallback both discover native open changes', async () => {
  for (const notification of ['beforetoggle', 'mutation']) {
    const f = fixture();
    const dialog = f.dialog();
    const controller = f.mount();
    f.setOpen(dialog, true, notification === 'beforetoggle');
    if (notification === 'mutation') await f.mutations();
    else await Promise.resolve();
    assert.equal(value(f.body, 'position'), 'fixed');
    f.setOpen(dialog, false, false);
    await f.settle();
    assert.equal(value(f.body, 'position'), '');
    controller.dispose();
  }
});

test('nested open dialogs hold one original scroll snapshot until the last close', async () => {
  const f = fixture();
  const saved = f.dialog({ open: true });
  const confirm = f.dialog();
  const controller = f.mount();
  f.window.scrollY = 0; // Fixed-body browsers may report a changed window offset.
  f.setOpen(confirm, true);
  await f.mutations();
  f.setOpen(confirm, false);
  await f.settle();
  assert.equal(value(f.body, 'position'), 'fixed');
  assert.equal(f.scrollCalls.length, 0);
  f.setOpen(saved, false);
  await f.settle();
  assert.equal(f.scrollCalls.length, 1);
  assert.deepEqual(f.scrollCalls[0], [{ left: 23, top: 672, behavior: 'instant' }]);
  controller.dispose();
});

test('immediate and microtask dialog handoffs never release or replace the original lock', async () => {
  for (const microtask of [false, true]) {
    const f = fixture();
    const cell = f.dialog({ open: true });
    const paste = f.dialog();
    const controller = f.mount();
    f.setOpen(cell, false);
    if (microtask) await f.mutations();
    assert.equal(value(f.body, 'position'), 'fixed');
    f.window.scrollY = 0;
    f.setOpen(paste, true);
    await f.settle();
    assert.equal(value(f.body, 'top'), '-672px');
    assert.equal(f.scrollCalls.length, 0);
    f.setOpen(paste, false);
    await f.settle();
    assert.deepEqual(f.scrollCalls, [[{ left: 23, top: 672, behavior: 'instant' }]]);
    controller.dispose();
  }
});

test('restores exact owned inline values and priorities while preserving unrelated changes', async () => {
  const f = fixture();
  const dialog = f.dialog();
  for (const [name, val, priority] of [
    ['position', 'relative', 'important'], ['top', '3px', ''], ['left', '7px', 'important'],
    ['right', '2px', ''], ['width', '91%', ''], ['overflow', 'clip', 'important'],
    ['overscroll-behavior', 'contain', ''], ['scroll-behavior', 'smooth', 'important'],
    ['overflow-x', 'scroll', 'important'], ['overflow-y', 'auto', ''],
    ['overscroll-behavior-x', 'auto', 'important'], ['overscroll-behavior-y', 'contain', ''],
  ]) f.body.style.setProperty(name, val, priority);
  f.root.style.setProperty('overflow', 'auto', 'important');
  f.root.style.setProperty('overscroll-behavior', 'auto');
  f.root.style.setProperty('scroll-behavior', 'smooth', 'important');
  f.root.style.setProperty('overflow-y', 'scroll', 'important');
  f.root.style.setProperty('overscroll-behavior-x', 'contain', 'important');
  const bodyBefore = styles(f.body);
  const rootBefore = styles(f.root);
  const controller = f.mount();
  f.setOpen(dialog, true);
  await f.mutations();
  assert.equal(value(f.body, 'position'), 'fixed');
  assert.equal(value(f.body, 'overflow-x'), 'hidden');
  assert.equal(f.body.style.getPropertyPriority('position'), 'important');
  assert.equal(value(f.root, 'overscroll-behavior-x'), 'none');
  f.body.style.setProperty('color', 'purple', 'important');
  f.root.style.setProperty('background', 'ivory');
  f.setOpen(dialog, false);
  await f.settle();
  assert.deepEqual(styles(f.body), [...bodyBefore, ['color', ['purple', 'important']]].sort(([a], [b]) => a.localeCompare(b)));
  controller.dispose();
  assert.deepEqual(styles(f.root), [...rootBefore, ['background', ['ivory', '']]].sort(([a], [b]) => a.localeCompare(b)));
});

test('blurs the closing dialog input before native focus restoration, without global blur', async () => {
  const f = fixture();
  const dialog = f.dialog({ open: true });
  const input = f.input(dialog);
  const controller = f.mount();
  f.document.activeElement = input;
  f.setOpen(dialog, false);
  assert.equal(input.blurCount, 1);
  await f.settle();
  assert.equal(input.blurCount, 1);
  controller.dispose();
});

test('mutation-only close and native close notification blur only their own editable input', async () => {
  for (const notification of ['mutation', 'close']) {
    const f = fixture();
    const dialog = f.dialog({ open: true });
    const input = f.input(dialog, 'input');
    const controller = f.mount();
    f.document.activeElement = input;
    dialog.open = false;
    if (notification === 'close') f.document.emit('close', { target: dialog });
    else await f.mutations();
    assert.equal(input.blurCount, 1);
    await f.settle();
    controller.dispose();
  }
});

test('closing an old dialog cannot blur the newly focused dialog input or square navigation', async () => {
  const f = fixture();
  const old = f.dialog({ open: true });
  const next = f.dialog();
  const input = f.input(next);
  const controller = f.mount();
  f.setOpen(old, false, false);
  f.setOpen(next, true);
  f.document.activeElement = input;
  f.document.emit('close', { target: old });
  await f.settle();
  assert.equal(input.blurCount, 0);
  assert.equal(f.document.activeElement, input);
  controller.sync();
  assert.equal(input.blurCount, 0);
  controller.dispose();
});

test('touch guarding prevents background gestures and leaves dialog content scrolling alone', () => {
  const f = fixture();
  const dialog = f.dialog({ open: true });
  const input = f.input(dialog);
  dialog.getBoundingClientRect = () => ({ left: 20, right: 370, top: 140, bottom: 460 });
  const controller = f.mount();
  const emit = (target, point = { clientX: 100, clientY: 200 }) => {
    let prevented = false;
    f.document.emit('touchmove', { target, touches: [point], cancelable: true, preventDefault() { prevented = true; } });
    return prevented;
  };
  assert.equal(emit(f.body), true);
  assert.equal(emit(input), false);
  assert.equal(emit(dialog, { clientX: 5, clientY: 5 }), true, 'backdrop events target the dialog itself');
  assert.equal(emit(dialog), false, 'the dialog itself must remain scrollable');
  assert.equal(emit(new Element('div', dialog)), false);
  const entry = f.document.listeners.get('touchmove')?.[0];
  assert.equal(entry?.options?.passive, false);
  controller.dispose();
  assert.equal(emit(f.body), false);
});

test('removing an open dialog releases its lock through child-list observation', async () => {
  const f = fixture();
  const dialog = f.dialog({ open: true });
  const controller = f.mount();
  dialog.isConnected = false;
  await f.settle();
  assert.equal(value(f.body, 'position'), '');
  assert.equal(f.scrollCalls.length, 1);
  controller.dispose();
});

test('dispose restores variables/classes/styles, cancels pending work and removes every listener', async () => {
  const f = fixture();
  f.root.style.setProperty('--dialog-center-x', '11vw', 'important');
  const rootBefore = styles(f.root);
  const inherited = f.dialog({ managed: true });
  const managed = f.dialog({ open: true });
  const controller = f.mount();
  f.setOpen(managed, false);
  await f.mutations();
  controller.dispose();
  controller.dispose();
  await f.settle();
  assert.equal(f.window.listenerCount(), 0);
  assert.equal(f.window.visualViewport.listenerCount(), 0);
  assert.equal(f.document.listenerCount(), 0);
  assert.ok(f.observers.every(observer => !observer.connected));
  assert.equal(f.timers.size, 0);
  assert.deepEqual(styles(f.root), rootBefore);
  assert.equal(value(f.body, 'position'), '');
  assert.equal(managed.classList.contains('viewport-dialog'), false);
  assert.equal(inherited.classList.contains('viewport-dialog'), true);
  assert.equal(f.scrollCalls.length, 1);
  controller.sync();
  f.window.emit('resize');
  assert.deepEqual(styles(f.root), rootBefore);
});

test('dispose before a queued beforetoggle sync cannot recreate styles or locks', async () => {
  const f = fixture();
  const dialog = f.dialog();
  const controller = f.mount();
  f.setOpen(dialog, true);
  controller.dispose();
  const restoredScrollCalls = f.scrollCalls.length;
  await Promise.resolve();
  assert.deepEqual(styles(f.root), []);
  assert.deepEqual(styles(f.body), []);
  assert.equal(restoredScrollCalls, 1, 'beforetoggle acquires the lock before autofocus');
  assert.equal(f.scrollCalls.length, restoredScrollCalls, 'queued work cannot restore twice');
});

test('each lock cycle snapshots the new scroll position rather than reusing the first', async () => {
  const f = fixture();
  const dialog = f.dialog({ open: true });
  const controller = f.mount();
  f.setOpen(dialog, false);
  await f.settle();
  f.window.scrollY = 900;
  f.setOpen(dialog, true);
  await f.mutations();
  assert.equal(value(f.body, 'top'), '-900px');
  f.setOpen(dialog, false);
  await f.settle();
  assert.equal(f.scrollCalls[1][0].top, 900);
  controller.dispose();
});

test('opening beforetoggle captures scroll before native autofocus changes the window offset', async () => {
  const f = fixture();
  const dialog = f.dialog();
  const controller = f.mount();
  f.document.emit('beforetoggle', { target: dialog, newState: 'open' });
  assert.equal(value(f.body, 'top'), '-672px');
  f.window.scrollY = 0;
  dialog.open = true;
  await f.mutations();
  assert.equal(value(f.body, 'top'), '-672px');
  controller.dispose();
  assert.equal(f.scrollCalls[0][0].top, 672);
});

test('a canceled opening releases its speculative beforetoggle lock', async () => {
  const f = fixture();
  const dialog = f.dialog();
  const controller = f.mount();
  f.document.emit('beforetoggle', { target: dialog, newState: 'open' });
  await f.settle();
  assert.equal(value(f.body, 'position'), '');
  assert.equal(f.scrollCalls.length, 1);
  controller.dispose();
});

test('a delayed close event for a reopened dialog cannot blur its active input', async () => {
  const f = fixture();
  const dialog = f.dialog({ open: true });
  const input = f.input(dialog);
  const controller = f.mount();
  f.document.activeElement = input;
  f.document.emit('close', { target: dialog });
  await f.settle();
  assert.equal(input.blurCount, 0);
  assert.equal(value(f.body, 'position'), 'fixed');
  controller.dispose();
});

test('invalid window dimensions use document dimensions then a finite minimum', () => {
  const f = fixture({ viewport: false });
  Object.assign(f.window, { innerWidth: NaN, innerHeight: 0 });
  Object.assign(f.root, { clientWidth: 320, clientHeight: 260 });
  const controller = f.mount();
  assert.equal(value(f.root, '--dialog-viewport-width'), '320px');
  assert.equal(value(f.root, '--dialog-viewport-height'), '260px');
  Object.assign(f.root, { clientWidth: 0, clientHeight: undefined });
  controller.sync();
  assert.equal(value(f.root, '--dialog-viewport-width'), '1px');
  assert.equal(value(f.root, '--dialog-viewport-height'), '1px');
  controller.dispose();
});

test('printing suspends fixed offsets and restores the same modal lock and original page position', async () => {
  const f=fixture(), dialog=f.dialog({open:true}), controller=f.mount();
  f.window.emit('beforeprint');
  assert.equal(value(f.body,'position'),'static');
  assert.equal(value(f.body,'top'),'auto');
  assert.equal(value(f.root,'overflow-y'),'visible');
  f.window.scrollY=0;
  f.window.emit('afterprint');
  assert.equal(value(f.body,'position'),'fixed');
  assert.equal(value(f.body,'top'),'-672px');
  f.setOpen(dialog,false);await f.settle();
  assert.equal(f.window.scrollY,672);assert.equal(value(f.body,'position'),'');
  controller.dispose();
});
test('closing during print or disposing cannot restore a stale fixed lock after printing', async () => {
  const f=fixture(), dialog=f.dialog({open:true}), controller=f.mount();
  f.window.emit('beforeprint');f.setOpen(dialog,false);await f.settle();f.window.emit('afterprint');
  assert.equal(value(f.body,'position'),'');assert.equal(value(f.root,'overflow-y'),'');
  controller.dispose();assert.equal(f.window.listenerCount(),0);
});
