---
"agent-inspect": patch
---

Record the actual HTML basename in the Evidence sidecar and refuse unsafe or colliding outputs:

- **HTML sidecar identity:** `--format html --out review.html` now lists that custom basename in `evidence.json` so `bundle verify` checks the file that was written.
- **Safe names and collisions:** Unsupported HTML basenames fail before any sidecar write. An existing `evidence.json` or HTML file is left unchanged.
- **Open and verify:** `bundle open` accepts the custom `.html` path or a sidecar directory that contains one HTML report. Default `evidence.html` output is unchanged.
