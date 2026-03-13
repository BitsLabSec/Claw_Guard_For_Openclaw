import type { IntelClient } from "./types.js";

export const noopIntelClient: IntelClient = {
  async evaluate() {
    return null;
  },
  async submit() {
    return;
  },
};
