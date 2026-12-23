import baseConfig from "@sslo/lint/oxlint.config";
import { defineConfig } from "oxlint";

export default defineConfig({
  extends: [baseConfig],
  plugins: ["typescript", "react", "import", "unicorn", "jest", "oxc", "promise"],
  jsPlugins: ["@tanstack/eslint-plugin-query", "@tanstack/eslint-plugin-router"],
  ignorePatterns: ["node_modules", ".turbo", ".tanstack", "dist", "src/routeTree.gen.ts"],
  rules: {
    "react/only-export-components": [
      "error",
      { customHOCs: ["createFileRoute", "createRootRouteWithContext"] },
    ],
    "@tanstack/query/exhaustive-deps": "error",
    "react/checked-requires-onchange-or-readonly": "error",
    "react/jsx-no-comment-textnodes": "error",
    "react/jsx-no-script-url": "error",
    "react/jsx-no-target-blank": "error",
    "react/no-unknown-property": "error",
    "react/static-components": "error",
    "react/unsupported-syntax": "error",
  },
  overrides: [
    // These write to the terminal on purpose
    { files: ["main.ts", "scripts/**"], rules: { "no-console": "off" } },
    // Copied from shadcn/ui, and kept as they come so they can be updated
    {
      files: ["src/components/ui/**"],
      rules: {
        complexity: "off",
        eqeqeq: "off",
        "react/only-export-components": "off",
        "anti-slop/no-chained-type-assertions": "off",
        "anti-slop/no-conditional-empty-object-spread": "off",
        "anti-slop/no-known-value-widening": "off",
        "anti-slop/no-module-mocking": "off",
        "anti-slop/no-object-parameters": "off",
        "anti-slop/no-reflect-apply": "off",
        "anti-slop/no-reflect-get": "off",
        "anti-slop/no-runtime-typeof": "off",
        "anti-slop/no-shape-in-symbol-names": "off",
        "anti-slop/no-unknown-parameters": "off",
        "anti-slop/no-unknown-returns": "off",
        "anti-slop/no-unknown-type-aliases": "off",
        "anti-slop/no-unsafe-dictionary-type": "off",
        "anti-slop/no-widen-then-assert": "off",
        "anti-slop/require-safety-comment-for-type-assertion": "off",
      },
    },
  ],
});
