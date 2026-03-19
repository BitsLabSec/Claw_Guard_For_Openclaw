import { SKILL_INSTALL_INTERNAL_SAFETY_REVIEW_PROMPTS } from "./internal-safety-review.js";

// Export one ordered list so prompt assembly stays deterministic across hook calls.
export function buildSkillInstallSafetyPromptSections(): string[] {
  return [...SKILL_INSTALL_INTERNAL_SAFETY_REVIEW_PROMPTS];
}
