# Evidence

## Decisions

- **Published before the first release.** The owner asked for it on 2026-12-31. The first lines of the page say that nothing is released yet, and each step says if it is built or planned.
- **No second build for publishing.** The pages come out of the job "Website" of the same run, so exactly what was checked and searched is published.
- **The tests of the pages build without the path,** so that they can name "/docs/". One test builds with the real path and with another one, and follows every link.
- **A link to the code on GitHub** stands at the top of each page now. Nothing led there before.
- **The table in docs/PRODUCT.md has a new row 7,** and the numbers after it are one higher.

## Checked live

- Published on 2026-12-31 by the run of the main branch after pull request 9: all checks passed on three systems, and then the job "Publish the website" ran for the first time. On the branch of the pull request it was left out.
- Followed every link and file at the real address, 12 addresses with 9 pages: all answer, every place in a page that a link names is there, and nothing leads out of the path of the website.
- Used it in Chrome at 1280 px in light and at 360 px in dark: one step further in all four scenes, and the page of the plan. No error, no cookie, no request to another server, and nothing scrolls sideways.
- Tried the step that looks for the newest state, outside of GitHub: "yes" for the newest commit, "no" for an older one, and a failure without an answer.
- GitHub lets only the main branch publish there. That rule came with turning on GitHub Pages.
- Not tried: a broken link that reaches the main branch. The job needs all checks, a test proves that a broken link fails them, and GitHub leaves out a job when one that it needs has failed. Two pushes that overtake each other were not tried either.

## Needs the owner

Nothing for this change. Open point 2 of docs/PRODUCT.md, what the makers of OpenSpec think of the name, is still open.
