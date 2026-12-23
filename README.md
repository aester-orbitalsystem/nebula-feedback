# Nebula feedback

The page where anyone can [report a bug or share an idea](https://aester-orbitalsystem.github.io/nebula-feedback/) about [Nebula Granular FX](https://github.com/aester-orbitalsystem/nebula-granular-fx), without an account.

- `docs/`: the page, served by GitHub Pages. `config.js` holds its public settings.
- `relay/`: a Cloudflare Worker. It checks that a person is sending, then writes the message in a private repository. Its two keys, `GITHUB_TOKEN` and `TURNSTILE_SECRET`, are kept in Cloudflare and never here.
- `tests/`: `node --test tests/worker.test.mjs`

The plugin opens the page with `#problem` or `#idea`, followed by details such as `&version=…&daw=…`. That part of an address never leaves the browser until the person sends the form.

GNU AGPLv3, like Nebula. The fonts Inter and Gilda Display are under the SIL Open Font License.
