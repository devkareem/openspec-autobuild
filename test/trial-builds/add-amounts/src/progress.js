const pieces = (things) => things.reduce((sum, thing) => sum + thing.amount, 0);

export function progress(things) {
  const packed = pieces(things.filter((thing) => thing.packed));
  if (packed === pieces(things)) return 'Everything is packed';
  return `${packed} of ${pieces(things)} packed`;
}
