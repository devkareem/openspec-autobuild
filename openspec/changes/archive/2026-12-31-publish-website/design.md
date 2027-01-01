## Context

The checks build the finished pages for each change already, search them for private things, and keep them as a download. See `.github/workflows/checks.yml`.

## Decisions

- **What was checked is what is published.** The checks keep the same pages a second time, in the form that GitHub Pages takes. Nothing is built again for publishing.
- **One job in `push.yml` publishes, and it needs all checks of that push.** So a failed check on any system leaves the website as it is. A workflow that starts after another one would run with more rights than needed, and our tests forbid that.
- **Only this job may change something, and only the website.** It gets none of our files and no package. So a bad package cannot use its rights.
- **An older state never replaces a newer one.** The checks of two pushes can end in the other order. So the job asks which commit is the newest on the main branch, and leaves the publishing to that one.
- **The address is one setting,** `base` in `site/astro.config.ts`. It has the name of the repository in it. The tests of the pages build without this path, and one test builds with the real one and with another one, and follows every link.

## Risks / Trade-offs

- [A newer push fails after an older one has passed] → The older one is not published either, if its checks end later. The next state that passes brings both.
- [Somebody takes the project for a part of OpenSpec] → Each page says that it is not.
