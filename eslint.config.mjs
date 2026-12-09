import nextVitals from "eslint-config-next/core-web-vitals";

const eslintConfig = [
  ...nextVitals,
  {
    rules: {
      // New in eslint-config-next 16. Flags the common "read browser storage /
      // URL on mount, then setState" pattern used across the app: keep it visible
      // as a warning instead of failing the lint.
      "react-hooks/set-state-in-effect": "warn",
    },
  },
  {
    ignores: [
      ".next/**",
      ".git-backup/**",
      "node_modules/**",
      "public/**",
      "scratch/**",
      "lib/generated/**",
    ],
  },
];

export default eslintConfig;
