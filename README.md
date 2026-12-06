# 📚 Tech Learning Library

A self-contained **study & interview-prep library** of in-depth technical guides — covering frontend, backend, web & APIs, and cloud/DevOps. Every guide is a single responsive HTML file with a searchable sidebar, copy-to-clipboard code blocks, real-world scenarios, and interview Q&A.

🔗 **Live site:** https://varunjakkampudi-tech.github.io/training/

**Start here:** [Full-stack learning path](./learning-path.html). Follow a four-week plan, practice with a browser-based idempotency lab, and explain a production-oriented task board in a senior interview. The path complements the existing reference guides without changing which guides the catalog publishes.

**Track your practice:** Use the [learner evidence checklist](./LEARNER-EVIDENCE.md) to reproduce a lab for each listed course and record what still needs manual or hosted verification. The [coverage matrix](./CURRICULUM.md) maps foundations, runnable practice and the next professional checkpoint for each catalog entry.

---

## 🌐 Selected guides

The live catalog reads `courses.json`; the table below is a quick reference, not a publication inventory.

| # | Guide | Category | Highlights |
|---|-------|----------|-----------|
| 1 | [JavaScript](https://varunjakkampudi-tech.github.io/training/javascript.html) | Frontend | Core language, async, closures, event loop |
| 2 | [React](https://varunjakkampudi-tech.github.io/training/react.html) | Frontend | Hooks, context, Router (loaders/actions), auth |
| 3 | [Material UI](https://varunjakkampudi-tech.github.io/training/materialui.html) | Frontend | Theming, components, styling patterns |
| 4 | [MongoDB](https://varunjakkampudi-tech.github.io/training/mongodb.html) | Backend | Gold-standard guide — CRUD, aggregation, indexing, design |
| 5 | [Node.js](https://varunjakkampudi-tech.github.io/training/nodejs.html) | Backend | Event loop, streams, V8/GC, production architecture |
| 6 | [Express.js](https://varunjakkampudi-tech.github.io/training/expressjs.html) | Backend | Middleware, lifecycle, streaming, resilience |
| 7 | [FastAPI](https://varunjakkampudi-tech.github.io/training/fastapi.html) | Backend | Async, Pydantic, dependency injection |
| 8 | [REST API](https://varunjakkampudi-tech.github.io/training/restapi.html) | Web & APIs | HTTP internals, conditional requests, webhooks |
| 9 | [SEO](https://varunjakkampudi-tech.github.io/training/seo.html) | Web & APIs | Technical SEO, Core Web Vitals, structured data |
| 10 | [Accessibility](https://varunjakkampudi-tech.github.io/training/accessibility.html) | Web & APIs | WCAG, ARIA, keyboard & screen-reader support |
| 11 | [Cross-Browser](https://varunjakkampudi-tech.github.io/training/crossbrowser.html) | Web & APIs | Compatibility, feature detection, testing |
| 12 | [AWS](https://varunjakkampudi-tech.github.io/training/aws.html) | Cloud & DevOps | 12 modules + hands-on Lambda & API Gateway serverless |
| 13 | [Linux Administration](https://varunjakkampudi-tech.github.io/training/linux.html) | Cloud & DevOps | Permissions, systemd, networking, scripting, hardening |
| 14 | [Docker](https://varunjakkampudi-tech.github.io/training/docker.html) | Cloud & DevOps | Multi-stage builds, Compose, React/FastAPI/Express |
| 15 | [Frontend System Design](https://varunjakkampudi-tech.github.io/training/frontend-system-design.html) | System Design | Rendering, data flow, and UI scaling |
| 16 | [Backend System Design](https://varunjakkampudi-tech.github.io/training/backend-system-design.html) | System Design | Architecture, storage, availability, and scaling |
| 17 | [Redis](https://varunjakkampudi-tech.github.io/training/redis.html) | System Design | Cache patterns, persistence, replication, and operations |\n| 18 | [Multi-tenant SaaS Design](https://varunjakkampudi-tech.github.io/training/multitenant-saas.html) | System Design | Tenant isolation, authorization boundaries, RLS, jobs, caches, and migrations |

---

## ✨ Features

- **📱 Fully responsive** — works on desktop, tablet, and mobile (collapsible sidebar, reflowing grids, horizontally scrollable code/diagrams).
- **🔎 Searchable sidebar** — filter topics instantly within each guide.
- **📋 Copy-to-clipboard** code blocks with syntax highlighting.
- **🌍 Real-world scenarios** and hands-on labs, not just theory.
- **❓ Interview Q&A** and scenario questions in every guide.
- **🎨 Distinct theme** per guide for quick visual recognition.
- **⚡ Zero build step** — pure HTML/CSS/JS, hosted free on GitHub Pages.

---

## 🚀 Running Locally

No dependencies or build are required. Serve the repository over HTTP so the homepage can fetch `courses.json`. The learning path can also be read without JavaScript or by opening its HTML directly.

```bash
# Clone
git clone https://github.com/varunjakkampudi-tech/training.git
cd training
python -m http.server 8000
# Visit http://localhost:8000/
```

---

## Hands-on workshops and AWS DevOps track

Nine in-progress additions are listed separately in the catalog: eight subject workshops and a 12–16 week AWS DevOps study track. Start with Web Platform and Git, then exercise persistence and Python. The operations sequence covers CI/CD, Kubernetes, observability, and defensive application design. Use the [curriculum matrix](./CURRICULUM.md) to choose what to study next and to see what still needs verification.

From the repository root:

```sh
python examples/check_training.py
node --test examples/*.test.mjs
python -m unittest discover -s examples -p "test_*.py"
python examples/git-team-workflow.py
```

The PostgreSQL lab requires local PostgreSQL binaries, and creates and stops a disposable loopback cluster. The Terraform sample and live Kubernetes drill require their own tools and are not covered by the automated suite. No AWS resources are created by these checks.


## Maintain the catalog

The homepage reads [courses.json](courses.json). To add or revise a guide, edit its HTML page and catalog entry together. Use a repository-relative `href`; `live: false` hides the entry from the homepage catalog, while `status` describes the state of the material. A guide's absence from the catalog does not make its direct URL private on a static site.

Before publishing, serve the repository over HTTP. Check that the JSON parses, the intended entry appears on the homepage, its relative links open, and the guide is usable in a narrow viewport and with a keyboard. Changes to the learning path should also be checked from [learning-path.html](learning-path.html).

## 📂 Structure

```
index.html          # Library hub (links to all guides)
learning-path.html  # Four-week path, capstone, and study lab
learning-lab.js     # Deterministic browser simulation
typescript.html     # Strict data-boundary lab
dsa-testing.html    # Binary search and test design lab
examples/           # Downloadable TypeScript/Node exercises
courses.json        # Catalog and publication status
javascript.html     # Frontend guides
react.html
materialui.html
mongodb.html        # Backend guides
nodejs.html
expressjs.html
fastapi.html
restapi.html        # Web & APIs guides
seo.html
accessibility.html
crossbrowser.html
aws.html            # Cloud & DevOps guides
linux.html
docker.html
README.md
```

---

## 🛠️ Tech

Plain **HTML + CSS + vanilla JavaScript** — each guide is fully self-contained (no external dependencies, no frameworks, no build). Deployed via **GitHub Pages** from the `main` branch.

---

_Built as a comprehensive study & interview resource. Contributions and suggestions welcome._
