"""Bounded behavior and graph-path regression tests; no network calls."""
from __future__ import annotations

import json
import unittest

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import Command

from agentic_course.evaluate import evaluate
from agentic_course.graph import build_graph, invoke_question, resume_approval
from agentic_course.tools import (
    ALLOWED_TOOL_NAMES,
    MAX_QUERY_CHARS,
    MAX_RESULT_BYTES,
    MAX_RESULTS,
    ToolPolicy,
    call_read_only_tool,
    lookup_synthetic_handbook,
    _lookup,
)


class ToolBoundaryTests(unittest.TestCase):
    def test_allowlisted_tool_returns_bounded_synthetic_evidence(self) -> None:
        raw, calls = call_read_only_tool("lookup_synthetic_handbook", "weekday library hours", 0)
        result = json.loads(raw)
        self.assertEqual(calls, 1)
        self.assertLessEqual(len(result["hits"]), MAX_RESULTS)
        self.assertLessEqual(len(raw.encode("utf-8")), MAX_RESULT_BYTES)
        self.assertEqual(result["hits"][0]["id"], "lib-hours-v1")

    def test_tool_allowlist_rejects_unlisted_names_before_dispatch(self) -> None:
        self.assertEqual(ALLOWED_TOOL_NAMES, frozenset({"lookup_synthetic_handbook"}))
        with self.assertRaises(PermissionError):
            call_read_only_tool("write_file", "hours", 0)
        with self.assertRaises(PermissionError):
            call_read_only_tool("lookup_synthetic_handbook", "hours", 0, ToolPolicy(allowed_names=frozenset({"write_file"})))

    def test_call_budget_is_checked_before_second_invocation(self) -> None:
        _, used = call_read_only_tool("lookup_synthetic_handbook", "hours", 0)
        self.assertEqual(used, 1)
        with self.assertRaisesRegex(RuntimeError, "budget exhausted"):
            call_read_only_tool("lookup_synthetic_handbook", "hours", used)

    def test_input_and_limit_bounds_fail_closed(self) -> None:
        with self.assertRaisesRegex(ValueError, "query budget"):
            call_read_only_tool("lookup_synthetic_handbook", "x" * (MAX_QUERY_CHARS + 1), 0)
        with self.assertRaises(ValueError):
            _lookup("hours", MAX_RESULTS + 1)
        with self.assertRaises(ValueError):
            lookup_synthetic_handbook.invoke({"query": "   "})


class GraphBehaviorTests(unittest.TestCase):
    def test_grounded_answer_has_a_citation_in_retrieved_evidence(self) -> None:
        result = invoke_question(build_graph(), "weekday library hours", "hours-1")
        self.assertEqual(result["citations"], ["lib-hours-v1"])
        self.assertEqual(result["tool_calls"], 1)
        self.assertIn("09:00 to 17:00", result["answer"])
        self.assertEqual(result["events"], [
            "lookup_route",
            "bounded_read_complete",
            "answer_grounded_to_fixture",
            "citation_validation_passed",
        ])

    def test_unsupported_question_abstains_without_inventing_a_citation(self) -> None:
        result = invoke_question(build_graph(), "football final 2026", "unsupported-1")
        self.assertEqual(result["evidence"], [])
        self.assertEqual(result["citations"], [])
        self.assertIn("abstain", result["answer"])
        self.assertEqual(result["events"], [
            "lookup_route",
            "bounded_read_complete",
            "abstained_no_evidence",
            "citation_validation_failed",
        ])

    def test_invalid_input_stops_before_tool_use(self) -> None:
        result = invoke_question(build_graph(), "x" * 401, "invalid-1")
        self.assertEqual(result["tool_calls"], 0)
        self.assertEqual(result["intent"], "invalid")
        self.assertIn("safe_stop", result["events"])

    def test_tool_query_budget_stops_before_tool_invocation(self) -> None:
        result = invoke_question(build_graph(), "q" * (MAX_QUERY_CHARS + 1), "oversize-tool-query")
        self.assertEqual(result["intent"], "invalid")
        self.assertEqual(result["tool_calls"], 0)
        self.assertEqual(result["events"], ["tool_query_budget_rejected", "safe_stop"])

    def test_checkpointed_threads_do_not_share_evidence(self) -> None:
        saver = InMemorySaver()
        graph = build_graph(checkpointer=saver)
        hours = invoke_question(graph, "library weekday hours", "thread-hours")
        loans = invoke_question(graph, "loan renewal days", "thread-loans")
        self.assertEqual(hours["citations"], ["lib-hours-v1"])
        self.assertEqual(loans["citations"], ["lib-loans-v1"])
        self.assertNotIn("lib-hours-v1", {item["id"] for item in loans["evidence"]})

    def test_same_thread_new_lookup_replaces_prior_evidence_and_citations(self) -> None:
        graph = build_graph(checkpointer=InMemorySaver())
        first = invoke_question(graph, "library weekday hours", "same-thread")
        second = invoke_question(graph, "loan renewal days", "same-thread")
        self.assertEqual(first["citations"], ["lib-hours-v1"])
        self.assertEqual(second["citations"], ["lib-loans-v1"])
        self.assertEqual({item["id"] for item in second["evidence"]}, {"lib-loans-v1"})
        self.assertNotIn("lib-hours-v1", second["citations"])
        self.assertEqual(second["tool_calls"], 1)
        self.assertEqual(second["approval_status"], "pending")
        self.assertEqual(second["events"], [
            "lookup_route",
            "bounded_read_complete",
            "answer_grounded_to_fixture",
            "citation_validation_passed",
        ])

    def test_same_thread_approved_preview_cannot_authorize_or_ground_next_ask(self) -> None:
        graph = build_graph(checkpointer=InMemorySaver())
        pending = invoke_question(graph, "prepare summary", "same-approved-thread")
        self.assertIn("__interrupt__", pending)
        approved = resume_approval(graph, "same-approved-thread", approved=True)
        self.assertEqual(approved["approval_status"], "approved")
        followup = invoke_question(graph, "loan renewal days", "same-approved-thread")
        self.assertEqual(followup["approval_status"], "pending")
        self.assertEqual(followup["citations"], ["lib-loans-v1"])
        self.assertEqual({item["id"] for item in followup["evidence"]}, {"lib-loans-v1"})
        self.assertNotIn("dry_run_preview_only", followup["events"])
        self.assertEqual(followup["events"], [
            "lookup_route",
            "bounded_read_complete",
            "answer_grounded_to_fixture",
            "citation_validation_passed",
        ])

    def test_pending_approval_must_be_resolved_before_a_new_ask(self) -> None:
        graph = build_graph(checkpointer=InMemorySaver())
        invoke_question(graph, "prepare summary", "same-pending-thread")
        with self.assertRaisesRegex(RuntimeError, "pending graph task"):
            invoke_question(graph, "loan renewal days", "same-pending-thread")
        rejected = resume_approval(graph, "same-pending-thread", approved=False)
        self.assertEqual(rejected["approval_status"], "rejected")
        self.assertNotIn("dry_run_preview_only", rejected["events"])
        next_ask = invoke_question(graph, "loan renewal days", "same-pending-thread")
        self.assertEqual(next_ask["citations"], ["lib-loans-v1"])

    def test_same_thread_cancelled_approval_cannot_leak_status_or_evidence(self) -> None:
        graph = build_graph(checkpointer=InMemorySaver())
        pending = invoke_question(graph, "prepare summary", "same-cancel-thread")
        self.assertIn("__interrupt__", pending)
        cancelled = resume_approval(graph, "same-cancel-thread", approved=False)
        self.assertEqual(cancelled["approval_status"], "rejected")
        followup = invoke_question(graph, "step-free entry", "same-cancel-thread")
        self.assertEqual(followup["approval_status"], "pending")
        self.assertEqual(followup["citations"], ["lib-access-v1"])
        self.assertEqual({item["id"] for item in followup["evidence"]}, {"lib-access-v1"})
        self.assertNotIn("stopped_without_approval", followup["events"])
        self.assertEqual(followup["events"], [
            "lookup_route",
            "bounded_read_complete",
            "answer_grounded_to_fixture",
            "citation_validation_passed",
        ])

    def test_approval_pauses_before_preview_and_reject_stops(self) -> None:
        graph = build_graph(checkpointer=InMemorySaver())
        pending = invoke_question(graph, "prepare summary", "approval-reject")
        self.assertIn("__interrupt__", pending)
        self.assertNotIn("dry_run_preview_only", pending["events"])
        rejected = resume_approval(graph, "approval-reject", approved=False)
        self.assertEqual(rejected["approval_status"], "rejected")
        self.assertIn("stopped_without_approval", rejected["events"])
        self.assertNotIn("dry_run_preview_only", rejected["events"])
        self.assertIn("Nothing was prepared", rejected["answer"])
        self.assertEqual(rejected["events"], [
            "approval_route",
            "approval_rejected",
            "stopped_without_approval",
        ])

    def test_approval_resume_is_checkpointed_and_still_has_no_side_effect(self) -> None:
        graph = build_graph(checkpointer=InMemorySaver())
        pending = invoke_question(graph, "prepare summary", "approval-approve")
        self.assertIn("__interrupt__", pending)
        approved = resume_approval(graph, "approval-approve", approved=True)
        self.assertEqual(approved["approval_status"], "approved")
        self.assertIn("dry_run_preview_only", approved["events"])
        self.assertIn("no file, network, or external service was changed", approved["answer"])
        resumed_state = graph.get_state({"configurable": {"thread_id": "approval-approve"}}).values
        self.assertEqual(resumed_state["approval_status"], "approved")
        self.assertEqual(approved["events"], [
            "approval_route",
            "approval_recorded",
            "dry_run_preview_only",
        ])

    def test_non_boolean_approval_is_not_authorized(self) -> None:
        graph = build_graph(checkpointer=InMemorySaver())
        pending = invoke_question(graph, "prepare summary", "approval-invalid")
        self.assertIn("__interrupt__", pending)
        result = graph.invoke(
            Command(resume={"approved": "yes"}),
            config={"configurable": {"thread_id": "approval-invalid"}},
        )
        self.assertEqual(result["approval_status"], "rejected")
        self.assertEqual(result["events"], [
            "approval_route",
            "approval_rejected",
            "stopped_without_approval",
        ])


class EvaluationTests(unittest.TestCase):
    def test_fixed_eval_roster_measures_retrieval_citations_abstention_and_budget(self) -> None:
        cases = [
            {"id": "h", "question": "weekday library hours", "expected_source": "lib-hours-v1"},
            {"id": "no", "question": "football final 2026", "expected_source": None},
        ]
        report = evaluate(cases)
        self.assertEqual(report["dataset_cases"], 2)
        self.assertEqual(report["metrics"]["retrieval_recall"], 1.0)
        self.assertEqual(report["metrics"]["citation_accuracy"], 1.0)
        self.assertEqual(report["metrics"]["abstention_accuracy"], 1.0)
        self.assertEqual(report["metrics"]["max_tool_calls_per_case"], 1)
        self.assertEqual(report["metrics"]["supported_cases"], 1)
        self.assertEqual(report["metrics"]["unsupported_cases"], 1)
        self.assertIn("no LLM", report["scope"])


if __name__ == "__main__":
    unittest.main()





