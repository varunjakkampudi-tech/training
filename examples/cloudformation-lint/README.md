# CloudFormation pull-request lint gate

Use Python 3.12 and the pinned [cfn-lint 1.61.0 release](https://github.com/aws-cloudformation/cfn-lint/releases/tag/v1.61.0).
From a Windows checkout, run these commands in PowerShell. Only dependency setup contacts public PyPI.
No AWS CLI, AWS login, stack, or deployment is needed.

```powershell
cd examples/cloudformation-lint
python -m venv .venv
.\.venv\Scripts\python.exe -m pip --isolated install --index-url https://pypi.org/simple --cache-dir .pip-cache --only-binary=:all: -r requirements.txt
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -B verify.py
```

The [template](./queue.json) models a synthetic receipt queue and its dead-letter queue. The source queue
uses a 45-second visibility timeout, while its redrive policy points at the second queue and limits receive
attempts. Both use SQS-managed server-side encryption; the dead-letter queue retains messages longer. Discuss
the timeout relative to your handler tail latency, the tradeoff between retrying and dead-lettering too early,
and how your consumers handle duplicates. The lab does not exercise actual SQS behavior or policy.

Predict the exact results below before running. The verifier lints the baseline and then changes one property
per temporary copy. It checks the real exit code, rule ID and JSON path in the tool’s report. It strips AWS
environment variables and disables instance metadata lookup for its subprocesses. Search the [SQS property
reference](https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-sqs-queue.html)
to explain both defects.

| Case | Expected result |
| --- | --- |
| Baseline | Exit 0, no diagnostics |
| Add misspelled VisiblityTimeout | Exit 2, E3002 on the unknown property |
| Pass an array as VisibilityTimeout | Exit 2, E3012 on the non-integer value |

For a senior-level extension, predict what happens when the visibility timeout changes from one valid
integer to another. Both values can lint; whether the change is acceptable depends on workload, queue
behavior and deployment consequences.

| Next gate | Question static lint cannot answer |
| --- | --- |
| [Review a change set](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-updating-stacks-changesets.html) | Which current resources would be created, updated, replaced or removed? A preview does not guarantee execution succeeds. |
| [Check drift](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-stack-drift.html) | Does supported live configuration still match the declared stack? No stack was read here. |
| [Verify service role and trust](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-iam-servicerole.html) | May CloudFormation assume the intended role, can deployers pass it, and does it have only the required permissions? No IAM evaluation was run. |
| [Estimate costs](https://calculator.aws/) and plan rollback | What would real usage, retention, or replacement cost, and how would you recover? No account or billing data was used. |
