---
"agent-inspect": patch
---

Replace checksum-valid IBANs and private home-directory paths on share and strict derived copies (`6.31.53`):

- **Share/strict redaction:** Detect ISO 13616 IBAN-shaped values with a valid MOD-97 checksum and Windows or Unix private home paths (`X:\Users\...`, `/Users/...`, `/home/...`) under share and strict profiles, including nested keys, arrays, and error strings. Keep those values on the local profile.
- **Safety assessment:** Classify the new detectors as high-confidence personal-data or path findings so residual `verify-safe` and bundle gating follow the transformed artifact.
- **Documentation & tests:** Document coverage, local retention, and the 8,000-character scan bound; add detector, verify-safe, and share/strict directory, ZIP, and HTML bundle regressions.
