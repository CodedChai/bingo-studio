import test from 'node:test';
import assert from 'node:assert/strict';
import { EditHistory } from './edit-history.js';

const draft = (title) => ({
  title, theme: '夜空 🌌', size: 3, free: false,
  cells: ['  keep spaces  ', '', 'café', 'e\u0301', '中心 🦊', '漢字', '\n', '🎉', 'آخر'],
  hiddenCenter: { text: ' Preserve me! ', enabled: true },
});

function edit(history, before, after) {
  history.checkpoint(before);
  history.changed(after);
}

test('empty and reset histories cannot traverse, including after focus', () => {
  const history = new EditHistory();
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, false);
  assert.equal(history.undo(), undefined);
  assert.equal(history.redo(), undefined);
  const a = draft('A');
  history.reset(a);
  history.checkpoint(a);
  history.checkpoint(structuredClone(a));
  assert.equal(history.canUndo, false);
  assert.equal(history.undo(a), undefined);
  assert.equal(history.redo(a), undefined);
  edit(history, a, draft('B'));
  history.undo(draft('B'));
  history.reset(a);
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, false);
});

test('checkpoint establishes an undo boundary and changed does not add boundaries', () => {
  const history = new EditHistory();
  const a = draft('A'), b = draft('B'), c = draft('C');
  history.reset(a);
  history.checkpoint(a);
  history.changed(b);
  history.changed(c);
  assert.equal(history.canUndo, true);
  assert.deepEqual(history.undo(c), a);
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, true);
  assert.deepEqual(history.redo(a), c);
});

test('unchanged checkpoint, refocus and changed preserve redo without no-op Undo', () => {
  const history = new EditHistory();
  const a = draft('A'), b = draft('B');
  history.reset(a);
  edit(history, a, b);
  assert.deepEqual(history.undo(b), a);
  for (let i = 0; i < 50; i++) {
    history.checkpoint(structuredClone(a));
    history.changed(structuredClone(a));
  }
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, true);
  assert.equal(history.undo(a), undefined);
  assert.equal(history.canRedo, true);
  assert.deepEqual(history.redo(a), b);
});

test('a genuine edit after Undo clears the redo branch', () => {
  const history = new EditHistory();
  const a = draft('A'), b = draft('B'), c = draft('C');
  history.reset(a);
  edit(history, a, b);
  history.undo(b);
  edit(history, a, c);
  assert.equal(history.canRedo, false);
  assert.equal(history.redo(c), undefined);
  assert.deepEqual(history.undo(c), a);
  assert.deepEqual(history.redo(a), c);
});

test('checkpoint synchronizes an unobserved change before remembering its boundary', () => {
  const history = new EditHistory();
  const a = draft('A'), b = draft('B'), c = draft('C');
  history.reset(a);
  edit(history, a, b);
  history.undo(b);
  history.checkpoint(c);
  assert.equal(history.canRedo, false);
  history.changed(draft('D'));
  assert.deepEqual(history.undo(draft('D')), c);
});

test('undo and redo synchronize unobserved genuine edits', () => {
  const history = new EditHistory();
  const a = draft('A'), b = draft('B'), c = draft('C');
  history.reset(a);
  history.checkpoint(a);
  assert.deepEqual(history.undo(b), a);
  assert.deepEqual(history.redo(a), b);
  assert.deepEqual(history.undo(b), a);
  assert.equal(history.redo(c), undefined);
  assert.equal(history.canRedo, false);
  assert.deepEqual(history.undo(c), a);
});

test('duplicate current boundaries are discarded while real boundaries remain traversable', () => {
  const history = new EditHistory();
  const a = draft('A'), b = draft('B');
  history.reset(a);
  edit(history, a, b);
  history.checkpoint(b);
  history.checkpoint(b);
  assert.deepEqual(history.undo(b), a);
  assert.deepEqual(history.redo(a), b);
  assert.equal(history.canRedo, false);
  assert.equal(history.redo(b), undefined);
});

test('bounded history retains only the most recent boundaries in either direction', () => {
  const history = new EditHistory({ limit: 3 });
  history.reset(draft('0'));
  for (let i = 0; i < 8; i++) edit(history, draft(String(i)), draft(String(i + 1)));
  for (const title of ['7', '6', '5']) assert.deepEqual(history.undo(), draft(title));
  assert.equal(history.canUndo, false);
  assert.equal(history.undo(), undefined);
  for (const title of ['6', '7', '8']) assert.deepEqual(history.redo(), draft(title));
  assert.equal(history.canRedo, false);
  assert.equal(history.redo(), undefined);
});

test('default history is bounded to 30 boundaries', () => {
  const history = new EditHistory();
  history.reset(draft('0'));
  for (let i = 0; i < 40; i++) edit(history, draft(String(i)), draft(String(i + 1)));
  for (let i = 39; i >= 10; i--) assert.deepEqual(history.undo(), draft(String(i)));
  assert.equal(history.undo(), undefined);
});

test('unchanged focus at capacity preserves all genuine transitions and redo', () => {
  for (const undoFirst of [false, true]) {
    const history = new EditHistory();
    history.reset(draft('0'));
    for (let i = 0; i < 30; i++) edit(history, draft(String(i)), draft(String(i + 1)));
    let current = 30;
    if (undoFirst) {
      assert.deepEqual(history.undo(), draft('29'));
      current--;
    }
    for (let i = 0; i < 5; i++) history.checkpoint(draft(String(current)));
    for (let i = current - 1; i >= 0; i--) assert.deepEqual(history.undo(), draft(String(i)));
    assert.equal(history.undo(), undefined);
    for (let i = 1; i <= 30; i++) assert.deepEqual(history.redo(), draft(String(i)));
    assert.equal(history.redo(), undefined);
  }
});

test('export and restore retain a detached pending checkpoint', () => {
  const history = new EditHistory({ limit: 2 });
  const a = draft('A'), b = draft('B'), c = draft('C');
  history.reset(a);
  edit(history, a, b);
  history.checkpoint(b);
  const backup = history.export();
  const restored = new EditHistory();
  restored.restore(backup);
  backup.pending = null;
  backup.past.length = 0;
  restored.changed(c);
  assert.deepEqual(restored.undo(), b);
  assert.deepEqual(restored.undo(), a);
  history.changed(c);
  assert.deepEqual(history.undo(), b);
});

test('repeated traversal preserves complete drafts, hidden center and Unicode exactly', () => {
  const history = new EditHistory();
  const states = [draft('  A\n🦊  '), { ...draft('B'), theme: 'paper', size: 5, free: true },
    { ...draft('C'), size: 2, free: false, extra: { nested: [null, true, 42, '𝄞'] } }];
  history.reset(states[0]);
  edit(history, states[0], states[1]);
  edit(history, states[1], states[2]);
  for (let i = 0; i < 10; i++) {
    assert.deepEqual(history.undo(states[2]), states[1]);
    assert.deepEqual(history.undo(states[1]), states[0]);
    assert.deepEqual(history.redo(states[0]), states[1]);
    assert.deepEqual(history.redo(states[1]), states[2]);
  }
});

test('caller drafts and returned snapshots are detached at every boundary', () => {
  const history = new EditHistory();
  const a = draft('A'), b = draft('B'), c = draft('C');
  const originalA = structuredClone(a), originalB = structuredClone(b);
  history.reset(a);
  history.checkpoint(a);
  history.changed(b);
  assert.deepEqual(a, originalA);
  assert.deepEqual(b, originalB);
  a.cells[0] = 'mutated A';
  b.hiddenCenter.text = 'mutated B';
  const restoredA = history.undo();
  assert.deepEqual(restoredA, originalA);
  restoredA.cells[0] = 'mutated undo result';
  const restoredB = history.redo();
  assert.deepEqual(restoredB, originalB);
  restoredB.cells[0] = 'mutated redo result';
  history.checkpoint();
  history.changed(c);
  assert.deepEqual(history.undo(), originalB);
});

test('export/restore round-trips independent current, both stacks and the limit', () => {
  const history = new EditHistory({ limit: 2 });
  const a = draft('A'), b = draft('B'), c = draft('C');
  history.reset(a);
  edit(history, a, b);
  edit(history, b, c);
  history.undo(c);
  const backup = JSON.parse(JSON.stringify(history.export()));
  const restored = new EditHistory();
  restored.restore(backup);
  assert.deepEqual(restored.export(), history.export());
  backup.past.length = 0;
  backup.future.length = 0;
  backup.current = null;
  assert.deepEqual(restored.undo(b), a);
  assert.deepEqual(history.redo(b), c);
  assert.deepEqual(restored.redo(a), b);
  assert.deepEqual(restored.redo(b), c);
  for (const [before, after] of [[c, draft('D')], [draft('D'), draft('E')]]) edit(restored, before, after);
  assert.deepEqual(restored.undo(), draft('D'));
  assert.deepEqual(restored.undo(), c);
  assert.equal(restored.undo(), undefined);
  const exported = restored.export();
  exported.future.length = 0;
  assert.equal(restored.canRedo, true);
});

test('empty histories can be backed up and restored', () => {
  const restored = new EditHistory();
  restored.reset(draft('old'));
  restored.restore(JSON.parse(JSON.stringify(new EditHistory().export())));
  assert.equal(restored.canUndo, false);
  assert.equal(restored.canRedo, false);
  assert.equal(restored.undo(), undefined);
  assert.equal(restored.redo(), undefined);
});
