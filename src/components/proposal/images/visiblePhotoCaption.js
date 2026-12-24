// A generic source credit remains available as alt text and library metadata.
export function visiblePhotoCaption(value) {
  if (typeof value !== 'string') return value;
  return value.replace(/(?:^|\s+·\s+)Artcoustic product photography\s*$/, '');
}
