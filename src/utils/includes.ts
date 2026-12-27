// The one `as readonly unknown[]` cast, so callers narrow through this predicate
// instead of casting their tuple to call `.includes` with an `unknown`.
export const includes = <T extends readonly unknown[]>(
  arr: T,
  value: unknown
): value is T[number] => (arr as readonly unknown[]).includes(value);
