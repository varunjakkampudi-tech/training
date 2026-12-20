# Security Evidence

Date: 19 Dec 2026 (header snapshot). Static site, no login/admin; lab
examples use synthetic data only.

## Live headers (GitHub Pages, curl -I 19 Dec 2026)
- Strict-Transport-Security: max-age=31556952
- Cache-Control: max-age=600, ETag present
- GitHub Pages does not allow custom CSP/X-Frame-Options headers; a platform limit of GitHub Pages.
- Mitigation: CSP + noindex meta on all 15 nested lab pages; no inline event handlers in labs;
  no secrets in repo (env files never committed); workflow permissions contents:read, actions pinned.

## Dependencies
- Site: zero runtime dependencies (static HTML/CSS/JS, no CDN).
- Labs: dependency versions are pinned where a lab declares dependencies;
  examples run locally with synthetic data.
- External requests: none required for reading; outbound links are references only.

## Content safety
- Copyable examples teach parameterized queries, authorization checks, secret handling, upload limits.
- No tracking/analytics scripts in course pages.
