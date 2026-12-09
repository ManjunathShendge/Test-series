import { describe, expect, it } from 'vitest';
import { parseProfileHint } from '@/lib/storage/device';

describe('parseProfileHint', () => {
  it('reads a saved name and https photo', () => {
    expect(parseProfileHint(JSON.stringify({ name: ' Asha Rao ', photoUrl: 'https://lh3.googleusercontent.com/a/x' }))).toEqual({
      name: 'Asha Rao',
      photoUrl: 'https://lh3.googleusercontent.com/a/x',
    });
  });

  it('keeps the name but drops a photo that is not https', () => {
    expect(parseProfileHint(JSON.stringify({ name: 'Asha', photoUrl: 'javascript:alert(1)' }))?.photoUrl).toBeNull();
    expect(parseProfileHint(JSON.stringify({ name: 'Asha', photoUrl: 'http://example.com/a.png' }))?.photoUrl).toBeNull();
  });

  it('ignores missing, blank or malformed values', () => {
    expect(parseProfileHint(null)).toBeNull();
    expect(parseProfileHint('not json')).toBeNull();
    expect(parseProfileHint(JSON.stringify({ name: '  ' }))).toBeNull();
    expect(parseProfileHint(JSON.stringify({ photoUrl: 'https://x.test/a.png' }))).toBeNull();
  });
});
