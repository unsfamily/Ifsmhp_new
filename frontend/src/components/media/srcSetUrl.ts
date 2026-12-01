/** First URL in an API srcSet whose descriptor is `{width}w`. */
export function srcSetUrl(srcSet: string | null | undefined, width: number) {
  if (!srcSet) return undefined;
  const part = srcSet.split(',').map(item => item.trim()).find(item => item.endsWith(`${width}w`));
  return part?.split(/\s+/)[0];
}
