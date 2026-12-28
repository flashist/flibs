# FLibs

FLibs supplies PixiJS display and input classes, resource queues, audio, localization and application services for Flashist projects.

## Loading files

A loader runs one item at a time by default. Register a separate named queue to opt a batch into parallel loading. In AppFramework, use the existing `getInstance(LoadManager)` after module initialization. A standalone app can create its own manager.

```ts
import { Loader, LoadManager } from "@flashist/flibs";

const manager = new LoadManager();
const levels = new Loader("levels", 2);
manager.addLoader(levels);

const files = ["map", "tiles", "actors"].map(id =>
    manager.load({ id, src: "assets/" + id + ".json", loader: levels.id })
);
await Promise.all(files.map(item => item.start()));
const map = files[0].data;
```

- The second constructor argument is a positive integer. Each loader has its own limit. Requests without a loader name still use the serial default.
- `add` starts work automatically. Set `autoStartOnAdd = false` before adding a batch, then call `start()` to schedule by descending priority. Equal priorities retain insertion order. Calling `start()` on a queued item also starts the queue and respects its limit.
- Use stable, distinct resource IDs across the app. Repeating an identical request shares its item. Reusing an ID for a different source or queue is an error. Different IDs can reference the same URL.
- Dependencies run in the same queue. A dependent starts its adapter only after all prerequisites succeed. A cycle is rejected before enqueueing. A failed prerequisite fails the dependent. Other work continues unless `stopOnError` is set.
- `getCurrentLoadingItem()` returns the oldest active item. `getCurrentLoadingItems()` returns a snapshot. Progress includes weighted partial progress and counts settled failures. Check status for success. An error takes precedence over other statuses in an aggregate group.
- `stop()` pauses the queue. Outstanding start promises reject with an `AbortError`. Call `start()` to resume unfinished work and obtain fresh promises. Completed and failed items stay terminal. With `stopOnError`, the first failure pauses the remaining items.
- Limits count active FLibs items. Pixi, Howler and browser font loaders may cache, share or continue transport work and may fetch subresources. FLibs ignores callbacks from superseded attempts. Custom asynchronous adapters should capture `this.startPromise` and call `this.isCurrentAttempt(attempt)` before reporting progress or results.
- Destroy the manager when its queues are no longer needed. Successfully loaded assets remain available to their owners. Release application resources when no longer in use.
- Deploy the generated JavaScript chunks alongside the entry script. The font adapter loads WebFont Loader on the first font request.

## Lifecycle

Await `app.init(options)` before reading `FApp.instance`. The shared input manager follows the most recently initialized app. Call `app.destroy()` at shutdown. Use `ServiceLocator.reset()` only when all registered services can be released.

## Development

Use Node 22.12+ or 24. Run `npm ci`, `npm run typecheck`, `npm test` and `npm run build`. Tests and local tooling stay outside the compiled source tree.

The library lockfile installs registry dependencies. To test a sibling FCore build, run `npm run deps:local` after `npm ci`. The command copies the sibling distribution into the installed tree. Another `npm ci` restores the locked versions. The FExamples checkout includes `npm run test:integration` for the five projects and `npm run size` for production JavaScript.
