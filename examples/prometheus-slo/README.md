# Prometheus SLO alert workshop

Windows x64 and Node.js 22+. Use [Prometheus 3.16.0](https://github.com/prometheus/prometheus/releases/tag/v3.16.0). Download
`prometheus-3.16.0.windows-amd64.zip` and `sha256sums.txt` from that release. Extract only after the ZIP’s SHA-256
matches the published manifest: `89c03c2f24400fb58668440b6d7226f68564acda27d657e77acfbda42be32cb3`.

From the checkout, the following PowerShell commands download through an already installed GitHub CLI into the
ignored lab folder, validate the checksum, and run the real lab. Alternatively download the two files in a
browser and start at `Get-FileHash`. No global install or cloud account is needed.

```powershell
cd examples/prometheus-slo
New-Item -ItemType Directory -Force .tools | Out-Null
gh release download v3.16.0 -R prometheus/prometheus --dir .tools --pattern 'prometheus-3.16.0.windows-amd64.zip' --pattern 'sha256sums.txt'
if ($LASTEXITCODE) { throw 'Prometheus download failed' }
$archive = 'prometheus-3.16.0.windows-amd64.zip'
$entry = Select-String -LiteralPath '.tools/sha256sums.txt' -SimpleMatch $archive
$published = ($entry.Line -split '\s+')[0]
$actual = (Get-FileHash -LiteralPath ".tools/$archive" -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actual -cne $published -or $actual -cne '89c03c2f24400fb58668440b6d7226f68564acda27d657e77acfbda42be32cb3') {
    throw 'Prometheus SHA-256 did not match'
}
Expand-Archive -LiteralPath ".tools/$archive" -DestinationPath .tools
node verify.mjs
```

The runner creates a disposable TSDB and a synthetic HTTP service, launches Prometheus on its own ephemeral
loopback address, checks configuration with `promtool`, and reads real alert state and recording rules through
the Prometheus HTTP API. It manages its own process and scratch directory but does not remove the downloaded
tools. To reproduce with a different binary location, pass its extracted directory as the only argument.

The readiness-like HTTP client drives requests through `/checkout`; that route generates both 200 and 503
responses. Only these requests count as eligible. The scraper reads two counters, and the alert divides the
error rate by the eligible request rate. A 90% objective leaves a 10% error budget, so an error ratio strictly
above 20% constitutes more than 2× burn. The guard requires both the short (4s) and long (10s) windows to
breach, at least 3 req/s in the short window, and continuous breach for 3s. Tiny timings are **for this exercise
only**. First a low-volume error phase stays inactive despite exceeding both ratios. A healthy high-volume sample must be observed before injecting sustained failures and after flushing both windows.

Record the outcome and timing differences on repeat runs rather than copying expected values. Predict how
changing only the long window or the `for` duration changes detection/recovery. Explain how you would separate
traffic too low to evaluate from a failed scrape in a real service. This is neither Alertmanager notification
delivery nor a hosted, production-SLO, or exporter-staleness test.
