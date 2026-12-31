## Context

See proposal.md. The line above the list comes from `add-progress-line`.

## Goals / Non-Goals

**Goals:** the page says how many pieces have to go into the bag.

**Non-Goals:** units such as pairs or liters.

## Decisions

- **The amount belongs to the thing,** next to its name, and is a whole number.
- **1 is not shown.** Most things are there once, and "1 × Map" is harder to read than "Map".
- **The server checks the amount too,** because not every browser does.
