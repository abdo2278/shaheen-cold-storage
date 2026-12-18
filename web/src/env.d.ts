/**
 * The build flag that says whether this bundle is the development one.
 *
 * `web/vite.config.ts` defines it: true for the dev server, false for a build.
 * It is written as a bare identifier rather than read from `import.meta.env` so
 * that the bundler replaces it with a literal and can drop every `if` that guards
 * the fixtures, which is what keeps the demo data out of the production download.
 * `typeof` keeps it harmless in Node, where the tests run and nothing defines it.
 */
declare const __SHAHEEN_DEV__: boolean
