import { describe, it, expect } from 'vitest';
import { parse } from '../src/parser/parse.js';
import { CORPUS } from './corpus.js';
import { check } from './check.js';

describe('real ways staff speak (corpus)', () => {
  for (const item of CORPUS) {
    it(item.s, () => expect(check(item, parse(item.s))).toEqual([]));
  }
});
