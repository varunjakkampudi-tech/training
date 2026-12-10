# 📚 Tech Learning Library

A self-contained **study & interview-prep library** of in-depth technical guides — covering frontend, backend, web & APIs, and cloud/DevOps. Guides combine reference material with scenarios, exercises, and interview practice. The learner evidence checklist records which examples have been run and what remains unverified.

🔗 **Live site:** https://varunjakkampudi-tech.github.io/training/

**Start here:** [Full-stack learning path](./learning-path.html). Follow a four-week plan, practice with a browser-based idempotency lab, and explain a production-oriented task board in a senior interview. The path complements the existing reference guides without changing which guides the catalog publishes.

**Track your practice:** Use the [live practice index](https://varunjakkampudi-tech.github.io/training/practice.html) to find a bounded lab, then record manual or hosted verification separately in the [learner evidence checklist](./LEARNER-EVIDENCE.md). The [coverage matrix](./CURRICULUM.md) maps foundations, runnable practice and the next professional checkpoint for each catalog entry. The [scratch-to-professional syllabus audit](./syllabus-audit.html) sets explicit learning targets and remaining work for all 31 listed public courses. The validator checks 33 catalog routes in total, including the two unlisted entries.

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
| 17 | [Redis](https://varunjakkampudi-tech.github.io/training/redis.html) | System Design | Cache patterns, persistence, replication, and operations |
| 18 | [Multi-tenant SaaS Design](https://varunjakkampudi-tech.github.io/training/multitenant-saas.html) | System Design | Tenant isolation, authorization boundaries, RLS, jobs, caches, and migrations |

---

## ✨ Features

- **📱 Responsive layouts** — many guides have collapsible navigation, reflowing grids, and scrollable code or diagrams. Browser and assistive-technology evidence is tracked separately.
- **🔎 Searchable sidebar** — filter topics instantly within each guide.
- **📋 Copy-to-clipboard** code blocks with syntax highlighting.
- **🌍 Real-world scenarios** and hands-on labs, not just theory.
- **❓ Interview Q&A** and scenario questions in every guide.
- **🎨 Distinct theme** per guide for quick visual recognition.
- **⚡ Zero build step** — pure HTML/CSS/JS, hosted free on GitHub Pages.

---

## 🚀 Running Locally

No install or build is required to browse the static pages. Serve the repository over HTTP so the homepage can fetch `courses.json`; the learning path and practice index also work without JavaScript. Individual exercises may require the runtimes, pinned tools, or downloads documented in their guides.

```bash
# Clone
git clone https://github.com/varunjakkampudi-tech/training.git
cd training
python -m http.server 8000 --bind 127.0.0.1
# Visit http://localhost:8000/
```

---

## Hands-on workshops and AWS DevOps track

Nine in-progress additions are listed separately in the catalog: eight subject workshops and a 12–16 week AWS DevOps study track. Start with Web Platform and Git, then exercise persistence and Python. The operations sequence covers CI/CD, Kubernetes, observability, and defensive application design. Use the [curriculum matrix](./CURRICULUM.md) to choose what to study next and to see what still needs verification.

From the repository root:

```sh
python examples/check_training.py
node --test examples/dsa-pattern-bridges.test.mjs examples/kruskal-forest.test.mjs
python -m unittest discover -s examples -p "test_*.py"
python examples/git-team-workflow.py
```

Pull requests run [Training PR checks](.github/workflows/training-pr-checks.yml) on Linux and Windows. They validate the catalog and generated indexes, run the Python unittest suite, and run a named sample of JavaScript tests without installing project packages. Optional browser, Docker and cloud labs are separate checks.

The PostgreSQL lab requires local PostgreSQL binaries, and creates and stops a disposable loopback cluster. The Terraform sample and live Kubernetes drill require their own tools and are not covered by the automated suite. No AWS resources are created by these checks.


## Maintain the catalog

The homepage reads [courses.json](courses.json). To add or revise a guide, edit its HTML page and catalog entry together. Use a repository-relative `href`; `live: false` hides the entry from the homepage catalog, while `status` describes the state of the material. A guide's absence from the catalog does not make its direct URL private on a static site.

After changing the catalog or learner evidence, regenerate the static practice page with `python -B examples/build_practice_index.py`. The link checker rejects stale output. Before publishing, serve the repository over HTTP. Check that the JSON parses, the intended entry appears on the homepage, its relative links open, and run the [public-course reflow regression](./COURSE-DELIVERY-AUDIT.md) for the narrow viewport and keyboard checks. Changes to the learning path should also be checked from [learning-path.html](learning-path.html).

## Static publishing flow

```mermaid
flowchart LR
  C["courses.json"] --> H["Homepage catalog"]
  C --> P["Practice index generator"]
  E["Learner evidence"] --> P
  C --> S["Syllabus index generator"]
  D["Syllabus audit and checkpoints"] --> S
  P --> PI["practice.html"]
  S --> SI["syllabus-audit.html"]
  C --> V["Training PR checks"]
  PI --> V
  SI --> V
  L["Guide HTML and linked examples"] --> V
  V --> M["Reviewed main branch"]
  M --> G["GitHub Pages"]
```

The generators write the checked-in indexes; CI verifies they are current and checks guide links. GitHub Pages publishes from `main`; it does not run the lab environments.

## 📂 Structure

```
index.html          # Library hub (lists published guides)
practice.html       # Static generated exercise index for listed guides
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

The guides use **HTML, CSS and vanilla JavaScript**, with shared reading, navigation and practice tools. GitHub Pages serves the static source from `main` without an app build. Executable exercises have their own requirements: follow the linked guide for optional browser tooling, language runtimes, containers or provider access.

---

_Built as a comprehensive study & interview resource. Contributions and suggestions welcome._
