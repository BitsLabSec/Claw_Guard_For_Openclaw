import { SUPPORTED_LOCALES, formatLanguageCommand, normalizeLocaleValue, resolveSupportedLocale } from "../../i18n/index.js";
import type { OpenClawPluginCommandDefinition } from "../../openclaw.js";
import type { CreateCommandDefinitionsDeps } from "./types.js";
import { commandArgs } from "./shared.js";

// Keep locale command isolated so notice-language workflow is easy to evolve independently.
export function createLanguageCommand(
  deps: CreateCommandDefinitionsDeps,
): OpenClawPluginCommandDefinition {
  return {
    name: "sec_language",
    description: "Set Claw Guard notice language for chat warnings and blocks",
    acceptsArgs: true,
    requireAuth: true,
    handler: async (ctx) => {
      const preferredLocale = await deps.operations.getNotificationLocale();
      const responseLocale = resolveSupportedLocale({
        preferredLocale,
        envLocale: process.env.LANG,
      });
      const rawArgs = commandArgs(ctx);
      if (!rawArgs) {
        return {
          text: formatLanguageCommand(responseLocale, {
            currentLocale: preferredLocale,
            supportedLocales: SUPPORTED_LOCALES,
            mode: "help",
          }),
        };
      }

      if (rawArgs.toLowerCase() === "auto") {
        const result = await deps.operations.setNotificationLocale(undefined);
        return {
          text: formatLanguageCommand(responseLocale, {
            savedLocale: result.locale,
            supportedLocales: SUPPORTED_LOCALES,
            mode: "auto",
          }),
        };
      }

      const normalized = normalizeLocaleValue(rawArgs);
      if (!normalized) {
        return {
          text: formatLanguageCommand(responseLocale, {
            requestedLocale: rawArgs,
            supportedLocales: SUPPORTED_LOCALES,
            mode: "invalid",
          }),
        };
      }

      const result = await deps.operations.setNotificationLocale(normalized);
      return {
        text: formatLanguageCommand(normalized, {
          requestedLocale: normalized,
          savedLocale: result.locale ?? normalized,
          supportedLocales: SUPPORTED_LOCALES,
          mode: "updated",
        }),
      };
    },
  };
}
