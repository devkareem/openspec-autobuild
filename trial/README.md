# Packing list

A web page with everything to pack for a trip. Write down what you need, tick what is in the bag, and press "Save".

You need Node 22.20 or newer. The program itself uses nothing else.

```bash
npm install
npm start
```

Then open <http://127.0.0.1:3000>. If this port is taken, choose another one with the variable `PORT`. The list is kept as long as the program runs.

## Work on it

- `src/app.js` answers the browser, `src/list.js` keeps the list, and the other files write the page. The page works without scripts in the browser.
- `test` has a test for each scenario of the specs. The tests start the server and send it requests.
- `openspec/specs` says what the page does today, and `openspec/changes` what is planned.

`npm run check` runs all tests and validates the specs.
