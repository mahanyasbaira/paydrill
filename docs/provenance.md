# Which code made the evidence

The Careful Shop and Naive Shop reports in [`evidence`](evidence) name engine commit `7f0fbf9`. That commit is in our private working repository, so you can't open it here. You can still check that this is the same code.

Git gives every folder an id that depends only on its contents. These are the ids at `7f0fbf9`:

| Folder | Tree id at `7f0fbf9` |
|---|---|
| `packages/engine` | `c8ab08821ea7b26a462a6d33f8afd2246f6754c5` |
| `packages/shared` | `8283af5ac86f89c87647409c9c6239b7328786d6` |
| `packages/cli` | `6c80dc9cffed6d5a55cd35f8a174dabb4fc20275` |
| `examples` | `27f94b2f8f8b2c718360c096da5973ef9a89193d` |
| `contracts` | `c12272b77334173c313ff2f52272d718d58cd81d` |

If a folder here still has the same id, every file in it is the same:

```sh
git rev-parse HEAD:packages/engine
```

If it's different, the code changed after the reports were recorded. `git log -- packages/engine` shows what changed, and the first commit here has the version that made the reports.

This shows that the code matches the commit the reports name. The name itself was written by our engine when it ran, so it's our word that the run used it. The transactions are on Stellar either way.

The MuxLedger report is older. It doesn't record its engine commit, its test asset or its observation times, and we haven't filled them in.
