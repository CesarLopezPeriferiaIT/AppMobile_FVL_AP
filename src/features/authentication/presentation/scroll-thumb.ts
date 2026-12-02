/**
 * Position and size of the custom scroll indicator of the consent dialogs.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

export const MIN_THUMB_HEIGHT = 24;

export type ScrollMetrics = {
  readonly visible: number;
  readonly content: number;
  readonly offset: number;
};

export type ScrollThumb = {
  readonly height: number;
  readonly top: number;
};

export const scrollThumbOf = ({ visible, content, offset }: ScrollMetrics): ScrollThumb | null => {
  if (visible <= 0 || content <= visible) {
    return null;
  }
  const height = Math.max((visible / content) * visible, MIN_THUMB_HEIGHT);
  const top = (offset / (content - visible)) * (visible - height);
  return { height, top: Math.min(Math.max(top, 0), visible - height) };
};
