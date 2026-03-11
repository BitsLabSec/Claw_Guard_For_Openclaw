import type { IntelClient } from "./types.js";

export const noopIntelClient: IntelClient = {
  async lookup() {
    return [];
  },
  async submit() {
    return;
  },
};

