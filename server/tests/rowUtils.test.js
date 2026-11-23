import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { isBlankCell, isBlankRow } from '../src/services/parsing/rowUtils.js';

describe('isBlankCell', () => {
  test('treats null, undefined, empty and whitespace-only text as blank', () => {
    for (const cell of [null, undefined, '', '   ', '\t']) {
      assert.equal(isBlankCell(cell), true);
    }
  });

  test('does not treat zero, false or text as blank', () => {
    for (const cell of [0, false, 'a', ' a ', '0']) {
      assert.equal(isBlankCell(cell), false);
    }
  });
});

describe('isBlankRow', () => {
  test('is true for an empty row and for rows of blank cells', () => {
    assert.equal(isBlankRow([]), true);
    assert.equal(isBlankRow(['', null, '  ', undefined]), true);
  });

  test('is false when any cell has a value (including 0)', () => {
    assert.equal(isBlankRow(['', 'x']), false);
    assert.equal(isBlankRow([null, 0]), false);
  });
});