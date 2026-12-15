# Reklue · 리클루

Flashcard learning and brain games for web, iOS, and Android. The app supports eight languages, spaced repetition, AI-assisted card creation, and deck sharing.

- Web: https://reklue.com
- `packages/web`: React + Vite web app
- `packages/mobile`: Expo / React Native app
- `packages/shared`: shared learning logic, state and brand configuration
- `worker-modules`: content pipeline and server-rendered SEO

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm dev:mobile
pnpm build
pnpm test:worker
```

The public brand is **Reklue** (Korean: **리클루**). The new canonical domain is `reklue.com`. The former `reeeeecallstudy.xyz` address redirects while its existing registration remains active. Workspace packages use `@reklue`. Registered app identifiers, the compatible deep-link scheme, stored preference keys, and service account identifiers remain stable for existing installs.

See [deployment instructions](DOCS/DEPLOYMENT/README.md) and [store listing copy](DOCS/MOBILE/STORE_METADATA.md). Updating the device home-screen name requires a new native build; updating the store listing is a separate release step.

## Business dashboard

Admins can open `/admin/business` to compare the last 7, 30 or 90 complete days in Seoul with the preceding period. The activity report excludes staff and counts distinct people per period. Signup outcomes include subsequent activity through the time of the query. The billing overview uses its own current and trailing 30-day windows in USD.

The seven-day outlook weights up to four complete weeks from oldest to newest and requires at least two weeks with activity. Its range shows past observations. **Export comparison JSON** includes only aggregates. Keep the file private because it includes billing information.
