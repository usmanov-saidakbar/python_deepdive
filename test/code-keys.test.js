const { test } = require('node:test');
const assert = require('node:assert/strict');
const K = require('../public/code-keys');
const C = K.CARET;

test('Enter keeps indentation, opens a Python block after ":" and closes it after return', () => {
  assert.equal(K.lineBreak('    x = 1', 9, 'python'), '\n    ');
  assert.equal(K.lineBreak('for x in y:', 11, 'python'), '\n    ');
  assert.equal(K.lineBreak('if a:  # why', 12, 'python'), '\n    ');
  assert.equal(K.lineBreak('        return x', 16, 'python'), '\n    ');
  assert.equal(K.lineBreak('  WHERE a = 1', 13, 'sql'), '\n  ');
  assert.equal(K.lineBreak('SELECT a: -- not python', 23, 'sql'), '\n');
  // Between brackets the closing one moves to its own line, cursor inside.
  assert.equal(K.lineBreak('WITH t AS ()', 11, 'sql'), '\n  ' + C + '\n');
  assert.equal(K.lineBreak('x = [', 5, 'python'), '\n    ');
});

test('indent, outdent and comment work on whole lines and keep the selection on the text', () => {
  const text = 'a\n  b\nc';
  const right = K.shiftLines(text, 0, text.length, 'sql', 1);
  assert.equal(right.text, '  a\n    b\n  c');
  assert.deepEqual([right.start, right.end], [2, text.length + 6]);
  const left = K.shiftLines('    x\n  y', 4, 4, 'python', -1);
  assert.deepEqual([left.from, left.to, left.text, left.start], [0, 5, 'x', 0]); // only the cursor's line
  assert.equal(K.shiftLines('x', 0, 0, 'python', -1), null);
  const on = K.toggleComment('  a\n\n  b', 0, 8, 'python');
  assert.equal(on.text, '  # a\n\n  # b');
  assert.equal(K.toggleComment(on.text, 0, on.text.length, 'python').text, '  a\n\n  b');
  assert.equal(K.toggleComment('select 1', 3, 3, 'sql').text, '-- select 1');
});

test('cursor moves up and down keep the column where the line allows it', () => {
  const text = 'abcdef\nab\nabcdef';
  assert.equal(K.verticalMove(text, 5, 1), 9);   // to the end of the short line
  assert.equal(K.verticalMove(text, 9, 1), 12);
  assert.equal(K.verticalMove(text, 12, -1), 9);
  assert.equal(K.verticalMove(text, 2, -1), 0);
  assert.equal(K.verticalMove(text, 14, 1), text.length);
});

test('suggestions offer your own names, table columns and keywords in the case you type', () => {
  const sql = 'select customer_id from customer_orders where cu';
  const got = K.suggestions(sql, sql.length, 'sql', ['customer_orders', 'cust_segment']).map(s => s.label);
  assert.deepEqual(got.slice(0, 3).sort(), ['cust_segment', 'customer_id', 'customer_orders']);
  assert.ok(got.includes('current'));
  const upper = K.suggestions('SELECT CO', 9, 'sql').map(s => s.label);
  assert.ok(upper.includes('COUNT()') && upper.includes('COALESCE()'));
  const count = K.suggestions('select co', 9, 'sql').find(s => s.label === 'count()');
  assert.deepEqual(count, { label: 'count()', insert: 'count(' + C + ')', replace: 2 });
  // No prefix: snippets, in the case the query already uses.
  assert.equal(K.suggestions('select 1\n', 9, 'sql')[0].insert, 'select ');
  assert.equal(K.suggestions('', 0, 'sql')[0].insert, 'SELECT ');
  // Python: methods after a dot, builtins as calls, nothing for an exact match.
  const dot = K.suggestions('names.ap', 8, 'python').map(s => s.label);
  assert.equal(dot[0], 'append()');
  assert.equal(K.suggestions('pri', 3, 'python')[0].insert, 'print(' + C + ')');
  assert.deepEqual(K.suggestions('total = 1\ntotal', 15, 'python').map(s => s.label), []);
});
