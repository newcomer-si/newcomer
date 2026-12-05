import { describe, expect, it } from 'vitest';
import { decode, encode, toLook, type Me } from '../src/ui/looks';

describe('your look, as other players receive it', () => {
  it('round-trips every field, including figure, hair style, clothes and hat', () => {
    const me: Me = { name: '', shirt: 7, skin: 6, hair: 5, pack: 5, figure: 1, style: 2, outfit: 2, hat: 2, hatColor: 7 };
    expect(decode(encode(me))).toEqual(me);
    const him: Me = { name: '', shirt: 0, skin: 0, hair: 0, pack: 0, figure: 0, style: 0, outfit: 0, hat: 0, hatColor: 0 };
    expect(decode(encode(him))).toEqual(him);
  });

  it('fits in the 22 bits the relay passes through', () => {
    const max: Me = { name: '', shirt: 7, skin: 6, hair: 5, pack: 5, figure: 1, style: 2, outfit: 2, hat: 2, hatColor: 7 };
    expect(encode(max) & 0x3fffff).toBe(encode(max));
  });
});

describe('hats tell real players from the crowd', () => {
  it('a real player always wears a hat', () => {
    for (let hat = 0; hat < 3; hat++) {
      const me: Me = { name: '', shirt: 0, skin: 0, hair: 0, pack: 0, figure: 0, style: 0, outfit: 0, hat, hatColor: 1 };
      expect(toLook(decode(encode(me))).hat).toBeGreaterThan(0);
    }
  });
});
