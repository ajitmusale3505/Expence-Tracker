import { describe, expect, it } from 'vitest';
import { parseMajorToMinor } from '@tracker/shared';

describe('web smoke test', () => {
  it('reuses shared money validation', () => {
    expect(parseMajorToMinor('250.75', 'INR')).toBe(25075);
  });
});
