/**
 * Tests for the position and size of the custom scroll indicator.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import {
  MIN_THUMB_HEIGHT,
  scrollThumbOf,
} from '../../../../src/features/authentication/presentation/scroll-thumb';

describe('scrollThumbOf', () => {
  it.each([
    ['nothing laid out yet', { visible: 0, content: 900, offset: 0 }],
    ['content that fits', { visible: 300, content: 300, offset: 0 }],
  ])('shows no thumb with %s', (_label, metrics) => {
    expect(scrollThumbOf(metrics)).toBeNull();
  });

  it('sizes the thumb by the visible share and places it at the top', () => {
    expect(scrollThumbOf({ visible: 300, content: 900, offset: 0 })).toEqual({
      height: 100,
      top: 0,
    });
  });

  it('moves the thumb to the bottom at the end of the content', () => {
    expect(scrollThumbOf({ visible: 300, content: 900, offset: 600 })).toEqual({
      height: 100,
      top: 200,
    });
  });

  it('keeps a minimum height for very long content', () => {
    expect(scrollThumbOf({ visible: 300, content: 30_000, offset: 0 })?.height).toBe(
      MIN_THUMB_HEIGHT,
    );
  });

  it.each([
    ['above the top', -50, 0],
    ['beyond the end', 2_000, 200],
  ])('clamps an overscroll %s', (_label, offset, top) => {
    expect(scrollThumbOf({ visible: 300, content: 900, offset })?.top).toBe(top);
  });
});
