// Dữ liệu hình của đề, giữ trong IndexedDB vì localStorage chỉ chứa được khoảng 5 MB.
// Nội dung câu chỉ nhắc tới hình bằng id trong thẻ [hình:id:rộngxcao].

const DATABASE = "tron-de";
const STORE = "images";
const DAY = 24 * 60 * 60 * 1000;

export interface StoredImage {
  id: string;
  blob: Blob;
}

interface Row extends StoredImage {
  savedAt: number;
}

export const imageIds = (text: string): string[] => [
  ...new Set([...text.matchAll(/\[hình:([0-9a-f]{16}):/g)].map((m) => m[1]!)),
];

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  // Lần sau được thử mở lại.
  opening.catch(() => (opening = null));
  return opening;
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const database = await open();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, mode);
    const request = work(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
}

// Hình của lần mở trang này. Vẫn dùng được khi trình duyệt không cho lưu.
const memory = new Map<string, Blob>();
const listeners = new Set<() => void>();

export function onImagesAdded(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Trả về false khi trình duyệt không lưu được. Khi đó hình mất lúc đóng trang.
export async function putImages(images: readonly StoredImage[]): Promise<boolean> {
  if (images.length === 0) return true;
  for (const { id, blob } of images) memory.set(id, blob);
  for (const listener of listeners) listener();
  try {
    const savedAt = Date.now();
    await run("readwrite", (store) => images.forEach(({ id, blob }) => store.put({ id, blob, savedAt } satisfies Row)));
    return true;
  } catch {
    return false;
  }
}

export async function getImage(id: string): Promise<Blob | null> {
  const known = memory.get(id);
  if (known) return known;
  try {
    return (await run<Row | undefined>("readonly", (store) => store.get(id)))?.blob ?? null;
  } catch {
    return null;
  }
}

// Xóa hình cũ hơn một ngày mà không đề nào trong localStorage còn nhắc tới.
// Chờ một ngày để không xóa hình của đề đang mở ở thẻ khác.
export async function cleanImages(now = Date.now()): Promise<void> {
  try {
    const saved = Object.keys(localStorage).map((key) => localStorage.getItem(key) ?? "");
    const used = new Set(saved.flatMap(imageIds));
    await run("readwrite", (store) => {
      store.openCursor().onsuccess = (event) => {
        const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
        if (!cursor) return;
        const { id, savedAt } = cursor.value as Row;
        if (!used.has(id) && now - savedAt > DAY) cursor.delete();
        cursor.continue();
      };
    });
  } catch {
    // Không dọn được thì để lần mở trang sau.
  }
}
