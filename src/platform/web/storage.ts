import type { KeyValueStore } from "@/core/storage";

/** localStorage-backed store. Every access is guarded: storage can be disabled (private mode, blocked cookies). */
export const webStorage: KeyValueStore = {
  async get(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  async set(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      /* storage unavailable: keep running in memory */
    }
  },
  async remove(key) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};
