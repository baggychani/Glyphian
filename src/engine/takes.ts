import type { Take } from "./ink";
export async function takesFor(
  char: string,
  change?: { add: Take } | { remove: string },
): Promise<Take[]> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("glyphian-handwriting", 1);
    req.onupgradeneeded = () =>
      req.result
        .createObjectStore("takes", { keyPath: "id" })
        .createIndex("char", "char");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise<Take[]>((resolve, reject) => {
      const tx = db.transaction("takes", change ? "readwrite" : "readonly");
      const store = tx.objectStore("takes");
      if (change)
        "add" in change ? store.add(change.add) : store.delete(change.remove);
      const req = store.index("char").getAll(char);
      tx.oncomplete = () =>
        resolve((req.result as Take[]).sort((a, b) => b.created - a.created));
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
