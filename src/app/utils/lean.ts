/**
 * Fast, response-identical helpers for `.lean({ defaults: true })` queries.
 *
 * Several Mongoose models define a `toJSON` transform that formats `createdAt`
 * and `updatedAt` using `new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })`.
 * Calling `.lean()` skips `toJSON`, so controllers using `.lean()` on those
 * models apply `formatISTTimestamps` to guarantee byte-identical JSON output
 * while avoiding Mongoose document hydration and repeated Intl construction.
 */

const istFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
  hour12: true,
});

export const formatIST = (d: Date | string | number): string => {
  const date = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(date.getTime())) return 'Invalid Date';
  return istFormatter.format(date);
};

export const formatISTTimestamps = <T extends Record<string, any> | null | undefined>(
  doc: T,
): T => {
  if (!doc || typeof doc !== 'object') return doc;
  if (doc.createdAt !== undefined && doc.createdAt !== null) {
    (doc as any).createdAt = formatIST(doc.createdAt);
  }
  if (doc.updatedAt !== undefined && doc.updatedAt !== null) {
    (doc as any).updatedAt = formatIST(doc.updatedAt);
  }
  return doc;
};

export const formatISTTimestampsList = <T extends Record<string, any>>(
  docs: T[],
): T[] => {
  for (let i = 0; i < docs.length; i++) {
    formatISTTimestamps(docs[i]);
  }
  return docs;
};
