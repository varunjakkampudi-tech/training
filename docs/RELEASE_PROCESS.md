# Release Process
- Only main (production, protected, deploy) and develop.
- Content trees kept identical; snapshot pushes create parallel history by design, documented here.
- Release tags vX.Y.Z on main; version.json carries current version.
- CI: validator, a11y/page-weight budget, Python suite incl interaction matrix, selected Node tests.
- Remaining external: domain/hosting, manual device/screen-reader proof.
