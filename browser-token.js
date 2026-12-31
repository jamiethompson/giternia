const legacyPrefix = "giternia.v1.";
const portablePrefix = "giternia.v2.";
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const legacyIvLength = 12;

export function isReusableToken(value) {
  return value.startsWith("giternia.");
}

function decode(value, prefix) {
  const encoded = value.slice(prefix.length);
  if (!/^[A-Za-z0-9_-]{1,2036}$/.test(encoded)) throw new Error("Invalid reusable token");
  return Uint8Array.from(atob(encoded.replaceAll("-", "+").replaceAll("_", "/")), (byte) => byte.charCodeAt(0));
}

export function createReusableToken(token, repository) {
  // The portable format carries the credential itself and must be kept private.
  const bytes = encoder.encode(JSON.stringify({ repository: repository.toLowerCase(), token }));
  const encoded = btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  if (encoded.length > 2036) throw new Error("Reusable token is too long");
  return portablePrefix + encoded;
}

async function readLegacyKey() {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("giternia-tokens", 1);
    request.onupgradeneeded = () => request.transaction.abort();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction("keys").objectStore("keys").get("github");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function openReusableToken(value, repository) {
  const ownerAndName = repository.toLowerCase();
  if (value.startsWith(portablePrefix)) {
    const data = JSON.parse(decoder.decode(decode(value, portablePrefix)));
    if (data?.repository !== ownerAndName || typeof data.token !== "string" || !data.token.trim()) {
      throw new Error("Invalid reusable token for this repository");
    }
    return { token: data.token, legacy: false };
  }

  if (value.startsWith(legacyPrefix)) {
    const payload = decode(value, legacyPrefix);
    const key = await readLegacyKey();
    if (!key) throw new Error("Reusable token key is unavailable");
    const iv = payload.subarray(0, legacyIvLength);
    const ciphertext = payload.subarray(legacyIvLength);
    const additionalData = encoder.encode(legacyPrefix + ownerAndName);
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData }, key, ciphertext);
    return { token: decoder.decode(plaintext), legacy: true };
  }

  throw new Error("Unsupported reusable token");
}
