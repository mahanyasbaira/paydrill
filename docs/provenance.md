# Which code made the evidence

The Careful Shop and Naive Shop reports in [`evidence`](evidence) name engine commit `7f0fbf9`. That is its id in our private working repository, which also holds research and planning notes. This public history was made from that one by leaving those files out, removing co-author lines and local tool settings from `.gitignore`, and replacing a personal email address. That gives every commit a new id.

Here, `7f0fbf9` is [`94be075`](https://github.com/mahanyasbaira/paydrill/commit/94be075dc2f10cb12485938e2cf020b424a350c9). The code in it wasn't changed. Git gives every folder an id that depends only on its contents, and these are the same in both:

| Folder | Tree id |
|---|---|
| `packages/engine` | `c8ab08821ea7b26a462a6d33f8afd2246f6754c5` |
| `packages/shared` | `8283af5ac86f89c87647409c9c6239b7328786d6` |
| `packages/cli` | `6c80dc9cffed6d5a55cd35f8a174dabb4fc20275` |
| `examples` | `27f94b2f8f8b2c718360c096da5973ef9a89193d` |
| `contracts` | `c12272b77334173c313ff2f52272d718d58cd81d` |

```sh
git rev-parse 94be075:packages/engine   # the code that made the reports
git rev-parse HEAD:packages/engine      # the code now
```

If the two differ, the engine changed after the reports were recorded, and `git log 94be075.. -- packages/engine` shows how.

You can't compare against our private repository, so the link between the two ids is our word. So is the id in the reports, which our engine wrote when it ran. The transactions are on Stellar either way.

The two `last-read` reports name engine commit `393b578`, which is [`c0b5f13`](https://github.com/mahanyasbaira/paydrill/commit/c0b5f1337c6d7a16f1b5153d921f68a98bf61725) here. These tree ids are the same in both:

| Folder | Tree id |
|---|---|
| `packages/engine` | `6cf211c366eadfbdf9746c71f3f3e84a69eab344` |
| `packages/shared` | `f5b0642d8aa8c078a69e5585dfbb37f9eeff2601` |
| `packages/cli` | `608e6fd506ca99f08c97dba5b0db1a6585e80b84` |

`examples` and `contracts` hadn't changed since the first runs.

The MuxLedger report is older. It doesn't record its engine commit, its test asset or its observation times, and we haven't filled them in.
