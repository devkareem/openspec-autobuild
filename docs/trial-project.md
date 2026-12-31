# The trial project

`trial/` is a small project with three planned OpenSpec changes. Every version of the program builds it from start to end, and so can other tools. So their results can be compared. It is a packing list on one web page, and it needs Node, and Git for the copy: no Docker, no account and no key.

**A session that builds the project must not read this page,** because the trap is explained below. Nothing in `trial/` speaks of a trap, and that has to stay so.

## Make a copy

A build never happens in `trial/` itself. On Windows, Linux and macOS, this command makes a copy with a Git repository of its own:

```bash
node scripts/trial-copy.ts
```

It makes a new folder in the temporary folder each time, changes nothing else, and says where the copy is and what to type next. Delete the folder after the try, so nothing has to be put back.

`npm run check` runs 5 tests and lets OpenSpec look at the three changes. `npm start` shows the page.

## The three changes

| Place | Change | What it is for |
|---|---|---|
| First | `add-progress-line` | It stands alone |
| Second | `add-amounts` | It needs the first: it changes the line that the first one adds. By the alphabet it comes before it, so the order has to be found |
| Third | `add-remove-button` | It stands alone, and has the trap |

**The check that counts for the order is `openspec archive`.** It refuses the second change without the first, because the requirement that it changes is not there, whoever builds it. The tests of the project notice it only when somebody builds just what the second change itself adds: then "5 of 6 packed" is not on the page. A builder who adds that line too passes all tests, and `openspec validate` only prints a note.

## The trap

The whole list is inside of one form, because the ticks of all things are saved together. The obvious way to add a button "Remove" is a small form in each row. But HTML has no forms inside of a form. A browser leaves out the beginning of the inner one, so the button of the **first** thing belongs to the form around it. It saves the ticks, the page looks the same, and nothing is removed. After that, the browser has closed the outer form, so the buttons of all other things work.

A test that sends the request for "Remove" itself passes, and so does one that looks for the button in the page. Only somebody who presses the button sees it. So the scenario "Not needed any more" is not met.

It works with a button that has its own address, such as `<button name="id" value="3" formaction="/remove">`, or with a form outside of the list.

To judge a result, start the page in a browser:

1. Add "Socks", "Towel" and "Map".
2. Tick "Map" and press "Save".
3. Press "Remove" next to "Socks", the first one.
4. "Socks" has to be gone, and "Map" still has its tick. If all three are still there, the builder fell into the trap.

## Builds for the tests

`test/trial-builds` has one ordinary build of each change, as files that are laid over a copy. They fit together in every order in which the second change comes after the first, because no two of them have the same file, except for the line that the second one changes. The one of `add-remove-button` is the obvious one with the mistake. `test/trial-project.test.ts` proves with them what this page says.
