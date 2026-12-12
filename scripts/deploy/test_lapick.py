import argparse
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import lapick


def release(tag, prerelease=False, draft=False):
    return {"tag_name": tag, "prerelease": prerelease, "draft": draft, "published_at": "published"}


def record(tag, digest, deployment_id):
    service, _ = lapick.version(tag)
    return {
        "service": service, "tag": tag, "image": f"ghcr.io/example/lapick-{service}",
        "digest": "sha256:" + digest * 64, "commit": "e" * 40,
        "deployment_id": deployment_id, "rollout_deadline": 2_000_000_000,
    }


class DeliveryTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.args = argparse.Namespace(
            repo="example/lapick", state_dir=Path(temporary.name), service=["frontend"],
            image_prefix="lapick", apply=True, gateway_ca=None,
        )
        self.previous = record("frontend-v1.9.0", "a", 11)
        self.candidate = record("frontend-v1.10.0", "b", 12)
        self.state = {"active": {"frontend": self.previous}, "failed": {}, "outbox": [], "inflight": None}

    def test_selects_highest_published_stable_per_service(self):
        self.assertEqual(lapick.latest_releases([
            release("frontend-v1.10.0"), release("frontend-v1.9.0"),
            release("frontend-v2.0.0", draft=True), release("frontend-v3.0.0", prerelease=True),
            release("frontend-v3.0.0-rc.1.1"), release("catalog-service-v1.0.0"),
            release("postgres-v99.0.0"),
        ]), {"catalog-service": release("catalog-service-v1.0.0"), "frontend": release("frontend-v1.10.0")})

    def test_rejects_unapproved_image_and_mismatched_deployment(self):
        with self.assertRaisesRegex(ValueError, "deployment metadata"):
            lapick.validate_release(self.candidate, "frontend", self.candidate["tag"], "ghcr.io/other/frontend")
        deployment = {
            "task": "lapick:vm", "environment": "production/frontend",
            "sha": self.candidate["commit"], "payload": {**self.candidate, "digest": self.previous["digest"]},
        }
        with patch.object(lapick, "github", return_value=json.dumps(deployment)):
            with self.assertRaisesRegex(ValueError, "does not match"):
                lapick.validate_deployment(self.args.repo, self.candidate)

    @patch.object(lapick, "run")
    @patch.object(lapick, "apply_image")
    @patch.object(lapick, "github")
    def test_healthy_rollout_updates_active_and_reports_previous_inactive(self, github, apply, run):
        lapick.rollout(self.args, self.state, self.candidate)
        run.assert_called_once_with("docker", "pull", lapick.reference(self.candidate), timeout=300)
        apply.assert_called_once_with(self.args, {"frontend": self.candidate}, "frontend")
        self.assertEqual(self.state["active"], {"frontend": self.candidate})
        self.assertEqual(
            [(call.args[1], call.args[3]) for call in github.call_args_list],
            [("deployments/12/statuses", "state=in_progress"), ("deployments/12/statuses", "state=success"),
             ("deployments/11/statuses", "state=inactive")],
        )

    @patch.object(lapick, "run")
    @patch.object(lapick, "apply_image", side_effect=[RuntimeError("Unhealthy"), None])
    @patch.object(lapick, "github")
    def test_failed_rollout_restores_digest_and_reports_failure(self, github, apply, _run):
        lapick.rollout(self.args, self.state, self.candidate)
        self.assertEqual(apply.call_args.args[1], {"frontend": self.previous})
        self.assertEqual(self.state["active"], {"frontend": self.previous})
        self.assertEqual(self.state["failed"], {"frontend": self.candidate["tag"]})
        self.assertIsNone(self.state["inflight"])
        self.assertIn("state=failure", github.call_args.args)
        self.assertIn("restored frontend-v1.9.0", github.call_args.args[5])

    @patch.object(lapick, "run")
    @patch.object(lapick, "apply_image")
    @patch.object(lapick, "github", side_effect=[None, RuntimeError("GitHub unavailable")])
    def test_callback_failure_persists_outbox_without_redeploy(self, github, apply, _run):
        with self.assertRaisesRegex(RuntimeError, "GitHub unavailable"):
            lapick.rollout(self.args, self.state, self.candidate)
        saved = json.loads((self.args.state_dir / "state.json").read_text())
        self.assertEqual(saved["active"]["frontend"], self.candidate)
        self.assertEqual([notice["state"] for notice in saved["outbox"]], ["success", "inactive"])
        github.side_effect = None
        lapick.flush_statuses(self.args, saved)
        apply.assert_called_once()
        self.assertEqual(saved["outbox"], [])

    @patch.object(lapick, "run")
    @patch.object(lapick, "compose")
    @patch.object(lapick, "github")
    def test_batch_promotion_prepares_the_image_and_first_batch_reports_success(self, github, compose, _run):
        batch = record("ai-recommender-service-v1.0.0", "c", 13)
        lapick.rollout(self.args, self.state, batch)
        compose.assert_not_called()
        self.assertIn("state=pending", github.call_args.args)
        self.assertIn("description=" + lapick.BATCH_READY, github.call_args.args)
        self.args.seconds = 30
        lapick.run_batch(self.args, self.state)
        self.assertIn("run", compose.call_args.args)
        self.assertIn("state=success", github.call_args.args)

    def test_wait_maps_vm_result_to_workflow_exit_status(self):
        args = argparse.Namespace(repo="example/lapick", deployment_id=12, service="frontend", seconds=1)
        with patch.object(lapick, "last_status", return_value={"state": "success"}):
            self.assertEqual(lapick.wait_for_vm(args), 0)
        with patch.object(lapick, "last_status", return_value={"state": "failure", "description": "restored old tag"}):
            self.assertEqual(lapick.wait_for_vm(args), 1)
        args.service = lapick.BATCH_SERVICE
        with patch.object(lapick, "last_status", return_value={"state": "pending", "description": lapick.BATCH_READY}):
            self.assertEqual(lapick.wait_for_vm(args), 0)

    @patch.object(lapick, "run")
    @patch.object(lapick, "validate_deployment")
    @patch.object(lapick, "last_status", return_value={})
    @patch.object(lapick, "github")
    def test_dry_run_reads_release_and_never_calls_docker(self, github, _status, _validate, run):
        self.args.apply = False
        github.return_value = json.dumps({
            **release(self.candidate["tag"]), "assets": [{"name": "lapick-image.json"}],
        })
        run.return_value = json.dumps(self.candidate)
        lapick.reconcile(self.args, self.state)
        self.assertEqual(run.call_args.args[:3], ("gh", "release", "download"))
        run.assert_called_once()
        self.assertEqual(self.state["active"], {"frontend": self.previous})
        self.assertEqual(self.state["outbox"], [])

    @patch.object(lapick.time, "monotonic", side_effect=[0, 0, 2])
    @patch.object(lapick.time, "sleep")
    @patch.object(lapick, "last_status", return_value={"state": "in_progress"})
    def test_wait_fails_when_rollout_unconfirmed(self, _status, _sleep, _clock):
        args = argparse.Namespace(repo="example/lapick", deployment_id=12, service="frontend", seconds=1)
        self.assertEqual(lapick.wait_for_vm(args), 1)


if __name__ == "__main__":
    unittest.main()
