## Why

Until now the program works for the people who wrote it. Others have to be able to install it with one command, understand what it does to their computer, and trust what it says.

## What Changes

- Make a package that installs with one command and works on Windows, macOS and Linux.
- Test it on all three systems with every commit.
- Write the documents: start, plan file, safety, supported agents, help when something goes wrong.
- Publish honest results of trial builds.
- Look through the whole history for private names, paths and keys before anything becomes public.

Out of scope: publishing itself. The owner does it, or asks for it.

Depends on open points 1 to 5 of docs/PRODUCT.md. They have to be answered before this change starts.

## Capabilities

### New Capabilities
- `installation`: installs, updates and removes the program, and checks if the computer is ready

### Modified Capabilities

None.

## Impact

Package, continuous integration, documents, license. First step toward a public repository.
