import baseConfig from "@sslo/lint/oxlint.config";
import { defineConfig } from "oxlint";

export default defineConfig({
  extends: [baseConfig],
  jsPlugins: ["@effect/eslint-plugin"],
  ignorePatterns: ["node_modules", ".turbo", "migrations"],
  rules: {
    "@effect/dprint": "off",
  },
});
