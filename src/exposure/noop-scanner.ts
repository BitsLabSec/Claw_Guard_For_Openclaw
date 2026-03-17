import type { ExposureScanner } from "./types.js";

export const noopExposureScanner: ExposureScanner = {
  async scan() {
    return [];
  },
};

