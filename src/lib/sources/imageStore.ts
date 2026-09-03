/**
 * Native IndexedDB wrapper for idea image blobs (v0.5 rich input, F2).
 *
 * Image BYTES live only here — the sessions store (localStorage) holds
 * SourceRef records (id/label/status), never bytes. All IDB access funnels
 * through an injectable IDBFactory so tests can run against an in-memory shim
 * without jsdom; production uses `globalThis.indexedDB`.
 *
 * If IndexedDB is unavailable (private mode, embedded webviews), every call
 * rejects with ImageStoreUnavailableError — the UI turns that into a visible
 * notice and the run continues without the image (F5: never blocks).
 */

export class ImageStoreUnavailableError extends Error {
  constructor(message = "IndexedDB is not available — images cannot be saved.") {
    super(message);
    this.name = "ImageStoreUnavailableError";
  }
}

const DB_NAME = "prompter.images.v1";
const STORE_NAME = "idea-images";

export function isImageStorageAvailable(): boolean {
  try {
    return typeof indexedDB !== "undefined" && indexedDB !== null;
  } catch {
    return false;
  }
}

function defaultFactory(): IDBFactory {
  if (!isImageStorageAvailable()) throw new ImageStoreUnavailableError();
  return indexedDB;
}

function openDb(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new ImageStoreUnavailableError(request.error?.message ?? "Failed to open the image store."));
    request.onblocked = () => reject(new ImageStoreUnavailableError("The image store is blocked by another open tab."));
  });
}

/** Runs one store operation inside a single transaction; resolves with the request result. */
async function withStore<T>(
  mode: IDBTransactionMode,
  factory: IDBFactory | undefined,
  run: (store: IDBObjectStore) => IDBRequest | void,
): Promise<T> {
  const db = await openDb(factory ?? defaultFactory());
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode);
      const request = run(tx.objectStore(STORE_NAME));
      tx.oncomplete = () => resolve((request?.result ?? undefined) as T);
      tx.onabort = tx.onerror = () =>
        reject(new Error(tx.error?.message ?? "Image store operation failed."));
    });
  } finally {
    db.close();
  }
}

/** Stores one image blob under the SourceRef id. */
export async function putIdeaImage(id: string, blob: Blob, factory?: IDBFactory): Promise<void> {
  await withStore<void>("readwrite", factory, (store) => store.put(blob, id));
}

/** Returns the stored blob, or null when the id is unknown (e.g. cleared browser data). */
export async function getIdeaImage(id: string, factory?: IDBFactory): Promise<Blob | null> {
  const result = await withStore<Blob | undefined>("readonly", factory, (store) => store.get(id));
  return result ?? null;
}

/** Deletes many image blobs in one transaction; missing ids are ignored. */
export async function deleteIdeaImages(ids: readonly string[], factory?: IDBFactory): Promise<void> {
  if (ids.length === 0) return;
  await withStore<void>("readwrite", factory, (store) => {
    for (const id of ids) store.delete(id);
  });
}
