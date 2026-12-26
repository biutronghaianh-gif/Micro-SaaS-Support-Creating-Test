// So sánh dữ liệu JSON mà không để ý thứ tự khóa, vì jsonb của PostgreSQL không giữ thứ tự khóa.
export function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => k in b && sameData(a[k as keyof typeof a], b[k as keyof typeof b]))
  );
}
