import { describe, expect, it } from 'vitest';
import { isApplePlatform } from './platform';

describe('isApplePlatform', () => {
  it('rotula ⌘ en Mac, iPhone y iPad (navigator.platform o userAgentData)', () => {
    for (const platform of ['MacIntel', 'macOS', 'iPhone', 'iPad']) expect(isApplePlatform(platform)).toBe(true);
  });

  it('rotula Ctrl en Linux, Windows, Android y si no se sabe', () => {
    for (const platform of ['Linux x86_64', 'Linux', 'Win32', 'Windows', 'Android', '']) {
      expect(isApplePlatform(platform)).toBe(false);
    }
  });
});
