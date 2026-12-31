export function progress(things) {
  const packed = things.filter((thing) => thing.packed).length;
  if (packed === things.length) return 'Everything is packed';
  return `${packed} of ${things.length} packed`;
}
