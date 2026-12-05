import { describe, expect, it } from 'vitest';
import { decode, encode, toLook, type Me } from '../src/ui/looks';

describe('your look, as other players receive it', () => {
  it('round-trips every field, including figure, hair style and clothes', () => {
    const me: Me = { name: '', shirt: 7, skin: 6, hair: 5, pack: 5, figure: 1, style: 2, outfit: 2 };
    expect(decode(encode(me))).toEqual(me);
    const him: Me = { name: '', shirt: 0, skin: 0, hair: 0, pack: 0, figure: 0, style: 0, outfit: 0 };
    expect(decode(encode(him))).toEqual(him);
  });

  it('fits in the 17 bits the relay passes through', () => {
    const max: Me = { name: '', shirt: 7, skin: 6, hair: 5, pack: 5, figure: 1, style: 2, outfit: 2 };
    expect(encode(max) & 0x1ffff).toBe(encode(max));
  });
});

describe('hats tell the crowd from real players', () => {
  it('a real player never wears a hat', () => {
    const me: Me = { name: '', shirt: 3, skin: 2, hair: 1, pack: 0, figure: 1, style: 1, outfit: 1 };
    expect(toLook(decode(encode(me))).hat ?? 0).toBe(0);
  });
});
