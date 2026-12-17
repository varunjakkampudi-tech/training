"""A small real LangGraph: route -> read -> ground, or pause for approval."""
from __future__ import annotations

from typing import Literal, TypedDict
import json

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt

from .tools import MAX_QUERY_CHARS, ToolPolicy, call_read_only_tool

MAX_QUESTION_CHARS = 400
MAX_GRAPH_STEPS = 8


class AgentState(TypedDict, total=False):
    question: str
    intent: str
    evidence: list[dict[str, str]]
    answer: str
    citations: list[str]
    tool_calls: int
    approval_status: str
    events: list[str]


def _append_events(state: AgentState, *new_events: str) -> list[str]:
    """Append this node's trace entries to the current request-local history."""
    return [*state.get("events", []), *new_events]


def _route(state: AgentState) -> dict[str, object]:
    question = state.get("question", "")
    if not isinstance(question, str) or not question.strip() or len(question) > MAX_QUESTION_CHARS:
        return {"intent": "invalid", "events": _append_events(state, "input_rejected")}
    if question.strip().casefold() == "prepare summary":
        return {"intent": "prepare_preview", "events": _append_events(state, "approval_route")}
    if len(question) > MAX_QUERY_CHARS:
        return {"intent": "invalid", "events": _append_events(state, "tool_query_budget_rejected")}
    return {"intent": "lookup", "events": _append_events(state, "lookup_route")}


def _choose_path(state: AgentState) -> Literal["lookup", "approval", "invalid"]:
    intent = state.get("intent")
    if intent == "lookup":
        return "lookup"
    if intent == "prepare_preview":
        return "approval"
    return "invalid"


def _retrieve(state: AgentState) -> dict[str, object]:
    raw, calls = call_read_only_tool(
        "lookup_synthetic_handbook",
        state["question"],
        state.get("tool_calls", 0),
        ToolPolicy(),
    )
    rows = json.loads(raw)["hits"]
    return {"evidence": rows, "tool_calls": calls, "events": _append_events(state, "bounded_read_complete")}


def _compose(state: AgentState) -> dict[str, object]:
    evidence = state.get("evidence", [])
    if not evidence:
        return {
            "answer": "I cannot support an answer from the synthetic handbook, so I will abstain.",
            "citations": [],
            "events": _append_events(state, "abstained_no_evidence"),
        }
    first = evidence[0]
    return {
        "answer": first["text"],
        "citations": [first["id"]],
        "events": _append_events(state, "answer_grounded_to_fixture"),
    }


def _validate(state: AgentState) -> dict[str, object]:
    evidence_ids = {row["id"] for row in state.get("evidence", [])}
    citations = state.get("citations", [])
    if not citations or any(citation not in evidence_ids for citation in citations):
        return {
            "answer": "I cannot verify a supported answer from the retrieved synthetic evidence, so I will abstain.",
            "citations": [],
            "events": _append_events(state, "citation_validation_failed"),
        }
    return {"events": _append_events(state, "citation_validation_passed")}


def _approval(state: AgentState) -> dict[str, object]:
    # No effect occurs before or after this interrupt. This is a dry-run preview gate.
    response = interrupt({
        "kind": "approval_required",
        "requested_action": "prepare_summary_preview",
        "effect": "none; this course fixture performs no external action",
        "summary": "Prepare a local preview from the synthetic handbook?",
    })
    approved = (
        isinstance(response, dict)
        and set(response) == {"approved"}
        and response.get("approved") is True
    )
    return {
        "approval_status": "approved" if approved else "rejected",
        "events": _append_events(state, "approval_recorded" if approved else "approval_rejected"),
    }


def _after_approval(state: AgentState) -> Literal["preview", "rejected"]:
    return "preview" if state.get("approval_status") == "approved" else "rejected"


def _preview(state: AgentState) -> dict[str, object]:
    # Deliberately no side effect: approval unlocks only a displayed dry-run message.
    return {
        "answer": "Approval recorded. A local summary preview is ready; no file, network, or external service was changed.",
        "events": _append_events(state, "dry_run_preview_only"),
    }


def _reject_approval(state: AgentState) -> dict[str, object]:
    return {
        "answer": "No approval was recorded. Nothing was prepared or changed.",
        "events": _append_events(state, "stopped_without_approval"),
    }


def _invalid(state: AgentState) -> dict[str, object]:
    return {"answer": "Input is empty or exceeds the course input limit; the run stopped.", "events": _append_events(state, "safe_stop")}


def build_graph(*, checkpointer: object | None = None):
    """Compile a fresh graph. Tests should use a fresh instance per test."""
    builder = StateGraph(AgentState)
    builder.add_node("route", _route)
    builder.add_node("retrieve", _retrieve)
    builder.add_node("compose", _compose)
    builder.add_node("validate", _validate)
    builder.add_node("approval", _approval)
    builder.add_node("preview", _preview)
    builder.add_node("reject_approval", _reject_approval)
    builder.add_node("invalid", _invalid)
    builder.add_edge(START, "route")
    builder.add_conditional_edges("route", _choose_path, {
        "lookup": "retrieve",
        "approval": "approval",
        "invalid": "invalid",
    })
    builder.add_edge("retrieve", "compose")
    builder.add_edge("compose", "validate")
    builder.add_edge("validate", END)
    builder.add_conditional_edges("approval", _after_approval, {
        "preview": "preview",
        "rejected": "reject_approval",
    })
    builder.add_edge("preview", END)
    builder.add_edge("reject_approval", END)
    builder.add_edge("invalid", END)
    return builder.compile(checkpointer=checkpointer if checkpointer is not None else InMemorySaver())


def invoke_question(graph, question: str, thread_id: str) -> AgentState:
    """Start a fresh ask in a thread, preserving only an outstanding interrupt.

    LangGraph resumes a checkpoint automatically when input is None, so new
    asks must supply a complete per-request state. Pending approval is the sole
    case where the caller should use ``resume_approval`` instead.
    """
    config = {
        "configurable": {"thread_id": thread_id},
        "recursion_limit": MAX_GRAPH_STEPS,
    }
    snapshot = graph.get_state(config)
    if snapshot.values and snapshot.next:
        raise RuntimeError(
            "thread has a pending graph task; resume or reject its approval before a new ask"
        )
    initial_state: AgentState = {
        "question": question,
        "intent": "",
        "evidence": [],
        "answer": "",
        "citations": [],
        "tool_calls": 0,
        "approval_status": "pending",
        "events": [],
    }
    return graph.invoke(initial_state, config=config)


def resume_approval(graph, thread_id: str, *, approved: bool) -> AgentState:
    """Resume a paused dry run with an explicit boolean decision."""
    return graph.invoke(
        Command(resume={"approved": approved}),
        config={
            "configurable": {"thread_id": thread_id},
            "recursion_limit": MAX_GRAPH_STEPS,
        },
    )

