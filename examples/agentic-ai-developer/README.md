# Agentic AI Developer: offline lab

This project is a deterministic **LangChain + LangGraph** exercise. It uses a fictional library handbook, a typed `@tool`, a real `StateGraph`, `InMemorySaver`, and LangGraph `interrupt`/`Command` resume. It makes no model/provider calls and needs no API key. After the pinned packages are installed, every run and test is local and offline.

## Safety envelope

- The only tool is `lookup_synthetic_handbook`, allowlisted by application code.
- It reads four hard-coded fictional entries. Limits: 180-character input, at most two results, 1,200 output bytes and one tool call per run.
- The graph has an 8-step recursion limit. Invalid input and missing evidence stop or abstain.
- `prepare summary` pauses at an approval interrupt. Reject is the default. Approval unlocks a display-only dry-run message; it changes no file and calls no network, database, shell, account or external service.
- Do not add tools or credentials to this fixture. It is not a production authorization example.

## Run on Python 3.11–3.13

From this directory:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python -m pip install -e .
.\.venv\Scripts\python -m unittest discover -s tests -v
$env:PYTHONPATH = "src"
.\.venv\Scripts\python -m agentic_course.evaluate
```

On macOS/Linux, use `python3 -m venv .venv` and `.venv/bin/python`. Installation downloads the pinned packages; after installation, runs, tests and evals make no network calls.

To inspect checkpointed approval in a Python shell:

```python
from agentic_course.graph import build_graph, invoke_question, resume_approval

graph = build_graph()
pending = invoke_question(graph, "prepare summary", "review-1")
print(pending["__interrupt__"])  # waiting for an explicit decision
print(resume_approval(graph, "review-1", approved=False)["answer"])
```

Expected evaluation fixture: five cases; retrieval, citation and abstention scores are each `1.0`; maximum tool calls per case is `1`. These are exact checks on a tiny constructed dataset, not a real-world quality estimate.

## Layout

- `src/agentic_course/tools.py`: LangChain tool, synthetic corpus, allowlist and budget checks.
- `src/agentic_course/graph.py`: typed state, graph, checkpoint and interrupt/resume.
- `src/agentic_course/evaluate.py`: deterministic local evaluator.
- `data/eval.json`: synthetic evaluation cases.
- `tests/test_agentic_course.py`: tool bounds, grounding, abstention, thread isolation, approval and eval tests.
- Learner guide: `../../agentic-ai-developer.html`.