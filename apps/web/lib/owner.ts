/** The owner's key lives in their browser and never in the address bar. */

const keyFor = (slug: string) => `ar_manage_${slug}`;

export function saveOwnerKey(slug: string, token: string) {
  try {
    window.localStorage.setItem(keyFor(slug), token);
  } catch {
    // Private browsing. The recap still works, it just cannot be edited later.
  }
}

export function dropOwnerKey(slug: string) {
  try {
    window.localStorage.removeItem(keyFor(slug));
    window.sessionStorage.removeItem(keyFor(slug));
  } catch {
    // Nothing to drop.
  }
}

/** Reads the key, lifting it out of a `#manage=` link the first time one is opened. */
export function readOwnerKey(slug: string): string | null {
  const fromHash = window.location.hash.match(/manage=([a-fA-F0-9]+)/)?.[1];
  if (fromHash) {
    saveOwnerKey(slug, fromHash);
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    return fromHash;
  }
  try {
    return window.localStorage.getItem(keyFor(slug)) ?? window.sessionStorage.getItem(keyFor(slug));
  } catch {
    return null;
  }
}

const NEWCOMER = "ar_newcomer";

/** Remembers a fresh recap so the wall can introduce it on the next visit, once. */
export function pointOut(slug: string) {
  try {
    window.sessionStorage.setItem(NEWCOMER, slug);
  } catch {
    // It will be on the wall either way.
  }
}

export function takeNewcomer(): string | null {
  try {
    const slug = window.sessionStorage.getItem(NEWCOMER);
    window.sessionStorage.removeItem(NEWCOMER);
    return slug;
  } catch {
    return null;
  }
}
