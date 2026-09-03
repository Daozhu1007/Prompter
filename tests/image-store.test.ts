import { describe, expect, it } from "vitest";
import {
  deleteIdeaImages,
  getIdeaImage,
  ImageStoreUnavailableError,
  isImageStorageAvailable,
  putIdeaImage,
} from "@/lib/sources/imageStore";
import { estimateDataUrlBytes, blobToDataUrl } from "@/lib/sources/imageUtils";
import { emptyIntent, sessionSchema, sourceRefSchema } from "@/lib/schemas";
import { emptySession } from "@/lib/types";

/*
 * v0.5 image persistence (F2): native IndexedDB wrapper exercised against an
 * in-memory IDB shim (the vitest environment is `node`), plus the
 * session-schema contract: sources persist as refs+notes, never raw text or
 * image bytes, and legacy sessions load unchanged.
 */

// ---------------------------------------------------------------------------
// Minimal in-memory IDBFactory shim — just enough surface for the wrapper.
// Event ordering mirrors real IDB: open's onupgradeneeded then onsuccess;
// store-request successes fire before the transaction completes.
// ---------------------------------------------------------------------------

type Backing = Map<string, Map<IDBValidKey, unknown>>;

class FakeRequest<T> {
  result?: T;
  error: DOMException | null = null;
  onsuccess: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onupgradeneeded: ((event: unknown) => void) | null = null;
  onblocked: (() => void) | null = null;
}

function makeIdbFactory(backing: Backing): IDBFactory {
  const open = (name: string, _version?: number): FakeRequest<IDBDatabase> => {
    const request = new FakeRequest<IDBDatabase>();
    const store = backing.get(name) ?? new Map<IDBValidKey, unknown>();
    backing.set(name, store);

    const db = {
      objectStoreNames: { contains: (_n: string) => true },
      transaction: (_names: string | string[], _mode?: IDBTransactionMode) => {
        const requestQueue: Array<() => void> = [];
        const settled = <R,>(result: R): FakeRequest<R> => {
          const req = new FakeRequest<R>();
          req.result = result;
          requestQueue.push(() => req.onsuccess?.());
          return req;
        };
        const tx = {
          objectStore: () => ({
            put: (value: unknown, key: IDBValidKey) => {
              store.set(key, value);
              return settled(undefined);
            },
            get: (key: IDBValidKey) => settled(store.get(key)),
            delete: (key: IDBValidKey) => {
              store.delete(key);
              return settled(undefined);
            },
          }),
          oncomplete: null as (() => void) | null,
          onabort: null as (() => void) | null,
          onerror: null as (() => void) | null,
        };
        // Runs after the synchronous withStore body has queued the store ops
        // and attached tx.oncomplete.
        queueMicrotask(() => {
          for (const fire of requestQueue.splice(0)) fire();
          tx.oncomplete?.();
        });
        return tx;
      },
      close: () => undefined,
    };

    queueMicrotask(() => {
      // Real IDB exposes `request.result` (the db) already during
      // onupgradeneeded — the production handler relies on that.
      request.result = db as unknown as IDBDatabase;
      request.onupgradeneeded?.(null);
      request.onsuccess?.();
    });
    return request;
  };
  return { open } as unknown as IDBFactory;
}

const backing: Backing = new Map();
const factory = makeIdbFactory(backing);

describe("imageStore (native IndexedDB wrapper, in-memory shim)", () => {
  it("reports availability from the environment", () => {
    expect(typeof isImageStorageAvailable()).toBe("boolean");
  });

  it("put → get round-trips a blob by ref id", async () => {
    const blob = new Blob(["image-bytes-1"], { type: "image/jpeg" });
    await putIdeaImage("img-a", blob, factory);
    const restored = await getIdeaImage("img-a", factory);
    expect(restored).not.toBeNull();
    expect(await restored?.text()).toBe("image-bytes-1");
  });

  it("returns null for unknown ids", async () => {
    await expect(getIdeaImage("img-missing", factory)).resolves.toBeNull();
  });

  it("overwrites an existing id (re-attach)", async () => {
    await putIdeaImage("img-b", new Blob(["v1"]), factory);
    await putIdeaImage("img-b", new Blob(["v2"]), factory);
    const blob = await getIdeaImage("img-b", factory);
    expect(await blob?.text()).toBe("v2");
  });

  it("deleteIdeaImages removes many ids in one call and ignores missing ids", async () => {
    await putIdeaImage("img-c1", new Blob(["c1"]), factory);
    await putIdeaImage("img-c2", new Blob(["c2"]), factory);
    await deleteIdeaImages(["img-c1", "img-c2", "img-never-existed"], factory);
    await expect(getIdeaImage("img-c1", factory)).resolves.toBeNull();
    await expect(getIdeaImage("img-c2", factory)).resolves.toBeNull();
  });

  it("rejects with ImageStoreUnavailableError when IndexedDB is absent", async () => {
    await expect(putIdeaImage("img-x", new Blob(["x"]), undefined)).rejects.toThrow(
      ImageStoreUnavailableError,
    );
  });

  it("deleting a session's blobs leaves other sessions' blobs intact", async () => {
    await putIdeaImage("img-keep", new Blob(["keep"]), factory);
    await putIdeaImage("img-drop", new Blob(["drop"]), factory);
    await deleteIdeaImages(["img-drop"], factory);
    const kept = await getIdeaImage("img-keep", factory);
    expect(await kept?.text()).toBe("keep");
    await expect(getIdeaImage("img-drop", factory)).resolves.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Payload budget estimate + isomorphic data URL (used by the hook's analyze)
// ---------------------------------------------------------------------------

describe("imageUtils", () => {
  it("estimates base64 payload size as 4/3 of the binary size", () => {
    expect(estimateDataUrlBytes(new Blob(["a".repeat(12)]))).toBe(16);
  });

  it("blobToDataUrl produces a data URL", async () => {
    const url = await blobToDataUrl(new Blob(["hi"], { type: "text/plain" }));
    expect(url.startsWith("data:")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Session persistence contract: refs + notes only, never bytes/text
// ---------------------------------------------------------------------------

describe("session schema — sources persistence (F2/F3)", () => {
  it("legacy sessions without sources load with sources: []", () => {
    const legacy = {
      phase: "done",
      attempt: 2,
      originalIdea: "old idea",
      intent: emptyIntent(),
      currentQuestion: null,
      pendingAnswer: null,
      history: [],
      gapAssessment: null,
      artifact: null,
      artifactMarkdown: null,
      reshuffleCount: 0,
      error: null,
      noDeltaStreak: 0,
      notice: null,
    };
    const parsed = sessionSchema.parse(legacy);
    expect(parsed.sources).toEqual([]);
  });

  it("a session with sources round-trips refs + notes verbatim", () => {
    const state = {
      ...emptySession(),
      phase: "done" as const,
      originalIdea: "new idea",
      sources: [
        sourceRefSchema.parse({
          id: "img-1",
          kind: "image",
          label: "shot.png",
          status: "ok",
          note: "Mock observed 1 image(s).",
        }),
        sourceRefSchema.parse({
          id: "url-1",
          kind: "url",
          label: "https://github.com/o/r",
          status: "failed",
          reason: "The link returned HTTP 404.",
        }),
      ],
    };
    const serialized = JSON.parse(JSON.stringify(sessionSchema.parse(state)));
    // No raw fetched text and no image bytes ever enter the store.
    expect(JSON.stringify(serialized)).not.toContain("raw.githubusercontent");
    expect(JSON.stringify(serialized)).not.toContain("base64");
    expect(sessionSchema.parse(serialized).sources).toEqual(state.sources);
  });
});
