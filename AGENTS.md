## Frontend changes

Read the relevant skills under `.agents/skills/` before making changes. For Astro UI work, consult `astro`, `tailwind-css-patterns`, `frontend-design`, and `modern-web-guidance`.

Use Tailwind utilities for component styling. Keep shared tokens and base styles in `src/styles/global.css`, and use component CSS for effects that need dedicated rules. Use the shared `page-width` utility for the 1440 px content container.

## Development

When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)
