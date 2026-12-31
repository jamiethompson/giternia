const prefix = "giternia.v1.";
const encoder = new TextEncoder();
const ivLength = 12;

export function isBrowserToken(value) {
  return value.startsWith("giternia.");
}

async function getKey(create) {
  const newKey = create
    ? await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
    : null;
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("giternia-tokens", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("keys");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  try {
    return await new Promise((resolve, reject) => {
      // A read-write transaction lets two tabs create tokens without replacing each other's key.
      const transaction = db.transaction("keys", create ? "readwrite" : "readonly");
      const keys = transaction.objectStore("keys");
      const request = keys.get("github");
      let key;
      request.onsuccess = () => {
        key = request.result ?? newKey;
        if (!request.result && newKey) keys.add(newKey, "github");
      };
      transaction.oncomplete = () => resolve(key);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

function parameters(iv, repository) {
  return { name: "AES-GCM", iv, additionalData: encoder.encode(prefix + repository.toLowerCase()) };
}

export async function createBrowserToken(token, repository) {
  const key = await getKey(true);
  const iv = crypto.getRandomValues(new Uint8Array(ivLength));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt(parameters(iv, repository), key, encoder.encode(token)));
  const payload = new Uint8Array(iv.length + ciphertext.length);
  payload.set(iv);
  payload.set(ciphertext, iv.length);
  return prefix + btoa(String.fromCharCode(...payload)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export async function openBrowserToken(value, repository) {
  const encoded = value.slice(prefix.length);
  if (!value.startsWith(prefix) || !/^[A-Za-z0-9_-]{39,2048}$/.test(encoded)) {
    throw new Error("Invalid reusable token");
  }
  const payload = Uint8Array.from(atob(encoded.replaceAll("-", "+").replaceAll("_", "/")), (byte) => byte.charCodeAt(0));
  const key = await getKey(false);
  if (!key) throw new Error("Reusable token key is unavailable");
  const iv = payload.subarray(0, ivLength);
  const ciphertext = payload.subarray(ivLength);
  const plaintext = await crypto.subtle.decrypt(parameters(iv, repository), key, ciphertext);
  return new TextDecoder("utf-8", { fatal: true }).decode(plaintext);
}
