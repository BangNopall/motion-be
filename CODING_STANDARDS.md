# Coding standards (read during review)

## Environment variables

Every env var a change introduces or reads:

- appears in `.env.example` and in the env list in `CLAUDE.md`;
- has defined behaviour when unset: a fallback that is safe, or a request or header that is skipped so the failure names the missing variable. Passing `undefined` through (for example into a header, where node-fetch sends the string `"undefined"`) is the failure to catch.
