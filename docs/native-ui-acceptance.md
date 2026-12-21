# Native UI acceptance before deployment

Run type checks, unit tests and the production build first. Then run the native UI gate against that exact built artifact. Do not deploy on a failed gate, a different source tree, missing evidence or an interrupted cleanup.

```sh
PLAYWRIGHT_MODULE=/absolute/path/to/playwright \
QA_BROWSER_EXECUTABLE=/absolute/path/to/chromium \
node scripts/qa/nativeUiGate.cjs \
  --dist /absolute/path/to/build-private \
  --manifest /absolute/path/to/build-manifest.json \
  --tree EXPECTED_SOURCE_TREE \
  --report /absolute/path/to/acceptance-report
```

The manifest must contain `candidate_tree`, `build_preview_origin` and `built_files` entries with `path` and `sha256`. Every compiled file is checked before launching. Harness changes have their own provenance and must not be described as part of an already frozen production tree.

The runner requires Node.js, the project's declared dependencies, an available Playwright installation and Chromium. HTTPS fixtures also require an existing OpenSSL executable. No installation or credentials are performed by the runner. Use an idle loopback port matching the build's configured preview origin. A busy port fails; the gate never stops another listener. Do not use ports reserved by another validation task.

All cards, messages, provider responses and saved files are disposable fixtures. The owned browser resolves the preview hostname to the owned loopback fixture listener. External requests are denied and fixture responses constrain connections and workers to that origin. The real application bundle, native UI, storage encoding and StreamSaver download path are exercised. Production data, provider keys and the user's browser are not used.

Acceptance covers greeting action restrictions and alternate replies; regular and legacy message actions; deletion confirmation/cancellation; branching; native editor closure after character deletion; actual JSON and PNG downloads and native reimport; navigation/reload persistence; and mobile overflow. Any JavaScript error, unexpected request, wrong observable outcome or cleanup error fails. `result.json` is written after independent cleanup of the owned browser, listener and ephemeral certificate. Downloaded cards and screenshots contain fixture content only.

## Preview fixture and additional checks

For the current World workspace, use the `private-preview` production artifact and its matching manifest. The native runner accepts a disposable HTTPS certificate only inside its owned test browser; it does not change the OS trust store or production TLS. The preview hostname is mapped to the owned loopback listener. The HTTP `private-local` build registers the application service worker and is not accepted by this isolated native runner.

The fixture encoder includes a scoped Node 24 compatibility workaround for msgpackr 1.10.1. It restores `Buffer.prototype.utf8Write` immediately after encoding.

Run `scripts/qa/profileUiGate.cjs` with the same artifact arguments and a separate report directory for each `QA_BATCH`: `feed`, `private`, `mobile`, and `inflight`. Run `scripts/qa/viewportGate.cjs` with those same arguments and its own report directory for the new-message indicator, hidden-conversation replies, direct-conversation switching, replacement saves with identical IDs after reload, and mobile reload. Use separate runs rather than competing fixture listeners.

A passing viewport run does not establish group switching or replacement-save behavior without reload. The native runner exercises a fresh StreamSaver worker by default; migration from an old worker requires an explicit `QA_UPGRADE_WORKER` fixture and separate evidence. Preserve failed reports as well as passing ones.

This gate does not establish physical-device, Tauri save-dialog or real-provider compatibility. Do not infer exhaustive feature coverage from a passing result. Keep failed attempts and report any remaining acceptance gaps. CI integration and deployment authorization remain separate tasks.
