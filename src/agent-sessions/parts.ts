// Reads single values out of JSON that another program wrote. What has another form than expected is
// undefined, because agents add and change things all the time.

export type Part = Record<string, unknown>;

export const isPart = (value: unknown): value is Part =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const partIn = (part: Part | undefined, key: string): Part | undefined => {
  const value = part?.[key];
  return isPart(value) ? value : undefined;
};

export const partsIn = (part: Part | undefined, key: string): Part[] => {
  const value = part?.[key];
  return Array.isArray(value) ? value.filter(isPart) : [];
};

/** An empty text says nothing, so it is undefined too. */
export const textIn = (part: Part | undefined, key: string): string | undefined => {
  const value = part?.[key];
  return typeof value === 'string' && value !== '' ? value : undefined;
};

export const numberIn = (part: Part | undefined, key: string): number | undefined => {
  const value = part?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
};
