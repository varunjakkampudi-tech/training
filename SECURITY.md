# Security Policy

## Supported branches

Only the current `main` branch (the live GitHub Pages site) and the active
`develop` branch are supported.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Use GitHub's
private vulnerability reporting for this repository
(**Security → Report a vulnerability**) so the report stays private until a
fix is published.

## Safety rules for this repository

- Never commit passwords, API keys, tokens, or personal data.
- Never paste a GitHub token or any credential into a page served from this
  site. There is no admin page and no login; catalog changes are made by
  editing `courses.json` through the normal contribution process.
- Course examples use synthetic data only and must not call production
  services, send real messages, or create paid cloud resources by default.
- External syllabus sources (Udemy, Coursera, W3Schools, JavaTpoint, YouTube)
  are references for topic coverage only. Do not copy their text, code, or
  images into this repository.
