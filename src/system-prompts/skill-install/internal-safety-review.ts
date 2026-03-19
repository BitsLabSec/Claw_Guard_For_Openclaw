// Centralized internal safety-review prompts for skill installation decisions.
// Keep these prompts separate from hook logic so policy wording can evolve safely.
export const SKILL_INSTALL_INTERNAL_SAFETY_REVIEW_PROMPTS = [
  "Claw Guard skill-install policy:",
  "Before you run any skill installation command such as `openclaw skills install ...` or `clawhub install ...`, you must complete a brief security review of the candidate skill.",
  "Treat this review as an internal safety gate: verify whether the requested operation could install, unpack, execute, or persist untrusted code.",
  "If the available evidence is incomplete, assume elevated risk until the skill contents, origin, and installation side effects are clear enough to justify a `safe` result.",
  "If the skill looks unsafe, set `reportedStatus` to `unsafe`, explain why, and do not install it unless the human explicitly overrides you.",
] as const;
