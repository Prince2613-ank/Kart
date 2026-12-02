export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "scope-enum": [
      2,
      "always",
      [
        "web",
        "api",
        "worker",
        "shared",
        "auth",
        "catalog",
        "search",
        "cart",
        "checkout",
        "orders",
        "payments",
        "seller",
        "infra",
        "ci",
        "docs",
        "deps",
        "repo",
      ],
    ],
  },
};
