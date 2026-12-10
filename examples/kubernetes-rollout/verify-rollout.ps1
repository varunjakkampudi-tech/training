#Requires -Version 7
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$KindExecutable,
    [Parameter(Mandatory)][string]$KubectlExecutable,
    [switch]$Professional
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$kind = (Resolve-Path -LiteralPath $KindExecutable).Path
$kubectl = (Resolve-Path -LiteralPath $KubectlExecutable).Path
$manifest = Join-Path $PSScriptRoot 'rollout.yaml'
$nodeImage = 'kindest/node:v1.34.11@sha256:44e222ee2132dab25ff87301682f89eb82c7880ea3a1bf543bfe9708fd08d67d'
$workloadImage = 'docker.io/library/busybox@sha256:66a6306db78bf2dbf3487f293aa8d6990d8e506fdffab9cc43fe422becf886e4'

function Assert-Lab([bool]$Condition, [string]$Message) {
    if (!$Condition) { throw $Message }
}

Assert-Lab ((Get-FileHash -Algorithm SHA256 -LiteralPath $kind).Hash -eq
    '4b22adaa135368c5a465d56bbd8e520cbea87272a06ca00b6078e7b81515c9fc') 'Use the official Windows AMD64 kind v0.33.0 executable.'
Assert-Lab ((Get-FileHash -Algorithm SHA256 -LiteralPath $kubectl).Hash -eq
    '8e352ca98d4cbba570731b0254705f88ef11dc0fd831d845e8b5bd21003bd778') 'Use the official Windows AMD64 kubectl v1.34.11 executable.'
Assert-Lab (![bool]$env:DOCKER_HOST) 'Unset DOCKER_HOST for this lab; only a verified local Docker endpoint is supported.'
$dockerEndpoint = (docker context inspect --format '{{.Endpoints.docker.Host}}' | Out-String).Trim()
Assert-Lab ($LASTEXITCODE -eq 0 -and $dockerEndpoint -match '^npipe:/+\./pipe/[^/]+$') 'A Windows local Docker named pipe is required; no remote Docker hosts.'
$engine = (docker info --format '{{.OSType}} {{.Architecture}}' | Out-String).Trim()
Assert-Lab ($LASTEXITCODE -eq 0 -and $engine -eq 'linux x86_64') 'This fixture uses a Docker Linux AMD64 engine and pinned AMD64 images.'

$cluster = 'training-rollout-' + [guid]::NewGuid().ToString('N').Substring(0, 12)
$context = "kind-$cluster"
$temp = Join-Path ([IO.Path]::GetTempPath()) $cluster
$config = Join-Path $temp 'kind.yaml'
$kubeconfig = Join-Path $temp 'kubeconfig'
$patchFile = Join-Path $temp 'readiness.json'
$professionalManifest = Join-Path $temp 'professional.yaml'
$evictionFile = Join-Path $temp 'eviction.json'
$labNamespace = 'default'
$providerWas = $env:KIND_EXPERIMENTAL_PROVIDER
$creating = $false
$tempOwned = $false

function Invoke-LabKube([string[]]$Arguments) {
    $result = & $kubectl --kubeconfig $kubeconfig --context $context --namespace $labNamespace --request-timeout=15s @Arguments
    if ($LASTEXITCODE -ne 0) { throw "kubectl exited $LASTEXITCODE for: $($Arguments -join ' ')" }
    $result
}

function Read-LabJson([string[]]$Arguments) {
    (Invoke-LabKube $Arguments | Out-String) | ConvertFrom-Json -Depth 100
}

function Get-LabEndpoints {
    $data = Read-LabJson @('get', 'endpointslices', '-l', 'kubernetes.io/service-name=app', '-o', 'json')
    foreach ($slice in $data.items) {
        foreach ($endpoint in $slice.endpoints) {
            if ($endpoint.conditions.ready -eq $true) { $endpoint }
        }
    }
}

function Await-LabEndpoints {
    $deadline = [Diagnostics.Stopwatch]::StartNew()
    do {
        $ready = @(Get-LabEndpoints)
        if ($ready.Count -eq 2) { return $ready }
        Start-Sleep -Milliseconds 500
    } until ($deadline.Elapsed.TotalSeconds -gt 15)
    throw "Expected two ready Service endpoints, found $($ready.Count)."
}

function Read-LabReconciliation([object[]]$Endpoints, [object]$Candidate) {
    $deployment = Read-LabJson @('get', 'deployment', 'rollout-demo', '-o', 'json')
    $replicaSets = Read-LabJson @('get', 'replicasets', '-l', 'app=rollout-demo', '-o', 'json')
    $pods = Read-LabJson @('get', 'pods', '-l', 'app=rollout-demo', '-o', 'json')
    $ownedSets = @($replicaSets.items | Where-Object {
        @($_.metadata.ownerReferences | Where-Object {
            $_.controller -and $_.kind -eq 'Deployment' -and $_.uid -eq $deployment.metadata.uid
        }).Count -eq 1
    })
    $readyPods = @($pods.items | Where-Object {
        @($_.status.conditions | Where-Object { $_.type -eq 'Ready' -and $_.status -eq 'True' }).Count -eq 1
    })
    $readyIds = @($readyPods | ForEach-Object { $_.metadata.uid })
    Assert-Lab ($deployment.spec.replicas -eq 2 -and
        $deployment.status.observedGeneration -eq $deployment.metadata.generation) 'Expected a controller observation of the current two-replica spec.'
    $endpointIds = @($Endpoints | ForEach-Object { $_.targetRef.uid })
    Assert-Lab ($readyIds.Count -eq 2 -and $endpointIds.Count -eq 2 -and
        @(Compare-Object -ReferenceObject $readyIds -DifferenceObject $endpointIds -CaseSensitive).Count -eq 0) 'Ready Pod UIDs and ready Service endpoint target UIDs disagree.'
    $setDesired = ($ownedSets | ForEach-Object { $_.spec.replicas } | Measure-Object -Sum).Sum
    if ($null -eq $Candidate) {
        Assert-Lab ($ownedSets.Count -eq 1 -and $setDesired -eq 2 -and @($pods.items).Count -eq 2) 'Stable Deployment did not reconcile to one owned ReplicaSet and two Pods.'
        Write-Output 'Reconciliation baseline: Deployment wants 2; owned ReplicaSet wants 2; Pods=2, Ready=2, ready endpoints=2.'
    } else {
        $candidateSet = @($ownedSets | Where-Object {
            $set = $_
            @($Candidate.metadata.ownerReferences | Where-Object {
                $_.controller -and $_.kind -eq 'ReplicaSet' -and $_.uid -eq $set.metadata.uid
            }).Count -eq 1
        })
        Assert-Lab ($ownedSets.Count -eq 2 -and $setDesired -eq 3 -and @($pods.items).Count -eq 3 -and
            $candidateSet.Count -eq 1 -and $candidateSet[0].spec.replicas -eq 1 -and
            $Candidate.metadata.uid -notin $readyIds) 'Expected one owned surge candidate, not a third ready Pod.'
        Write-Output 'Reconciliation negative: Deployment wants 2; owned ReplicaSets want 3 with surge; Pods=3, Ready=2, ready endpoints=2.'
    }
}

function Read-ServiceBody([object]$Endpoint, [string]$ServiceAddress) {
    $body = Invoke-LabKube @('exec', $Endpoint.targetRef.name, '--',
        'wget', '-T', '3', '-qO-', ("http://{0}:80/" -f $ServiceAddress))
    Assert-Lab (($body | Out-String).Trim() -ceq 'healthy-v1') 'Service did not return healthy-v1 over ClusterIP.'
}

function Write-LabObject([hashtable]$Object) {
    $Object | ConvertTo-Json -Depth 20 -Compress |
        & $kubectl --kubeconfig $kubeconfig --context $context --namespace $labNamespace --request-timeout=15s create -f -
    Assert-Lab ($LASTEXITCODE -eq 0) "Could not create owned fixture $($Object.metadata.name)."
}

function New-OversizedCapacityProbe([long]$CpuMilli) {
    Write-LabObject @{
        apiVersion = 'v1'; kind = 'Pod'; metadata = @{name = 'probe-oversized'}
        spec = @{
            automountServiceAccountToken = $false; restartPolicy = 'Never'
            containers = @(@{
                name = 'probe'; image = $workloadImage; imagePullPolicy = 'IfNotPresent'; command = @('true')
                resources = @{requests = @{cpu = "$($CpuMilli)m"; memory = '8Mi'}; limits = @{memory = '16Mi'}}
            })
        }
    }
}

function Write-LabProbeDiagnostics([string]$Name) {
    try {
        $probePod = Read-LabJson @('get', 'pod', $Name, '-o', 'json')
        $events = Read-LabJson @('get', 'events', '--field-selector', "involvedObject.uid=$($probePod.metadata.uid)", '-o', 'json')
        $detail = @{
            node = $probePod.spec.PSObject.Properties['nodeName']?.Value
            status = $probePod.status
            events = @($events.items | Select-Object reason, message, count -Last 8)
        }
        Write-Warning "Owned Pod $Name diagnostics: $($detail | ConvertTo-Json -Depth 12 -Compress)"
    } catch {
        Write-Warning "Could not collect owned Pod $Name diagnostics: $($_.Exception.Message)"
    }
}

function Wait-LabBudget([int]$Allowed) {
    $timer = [Diagnostics.Stopwatch]::StartNew()
    do {
        $budget = Read-LabJson @('get', 'pdb', 'rollout-budget', '-o', 'json')
        if ($budget.PSObject.Properties['status'] -and $budget.status.PSObject.Properties['observedGeneration'] -and
            $budget.status.observedGeneration -eq $budget.metadata.generation -and
            $budget.status.currentHealthy -eq 2 -and $budget.status.expectedPods -eq 2 -and
            $budget.status.disruptionsAllowed -eq $Allowed) { return }
        Start-Sleep -Milliseconds 300
    } until ($timer.Elapsed.TotalSeconds -gt 15)
    throw "Budget never observed the expected generation and $Allowed allowed disruption(s): $($budget | ConvertTo-Json -Depth 12 -Compress)"
}

function Read-ProfessionalService([string]$ClientPod, [string]$Address, [object[]]$Endpoints) {
    $body = Invoke-LabKube @('exec', $ClientPod, '--', 'wget', '-T', '3', '-qO-', ("http://{0}:80/" -f $Address))
    Assert-Lab (($body | Out-String).Trim() -ceq 'healthy-v1') 'The sampled ClusterIP response was not healthy-v1.'
    Write-Output ("{0:o} sample: {1} ready endpoint(s), body=healthy-v1." -f [DateTimeOffset]::UtcNow, $Endpoints.Count)
}

function Invoke-ProfessionalScenario {
    # This is reachable only after the owned, pinned, loopback cluster has been checked.
    Invoke-LabKube @('create', 'namespace', $labNamespace)
    # Give the replacement a visible warm-up without rolling the Deployment twice.
    $fixture = [IO.File]::ReadAllText($manifest)
    $probe = [regex]'(?m)^([ ]+)readinessProbe:\r?$'
    Assert-Lab ($probe.Matches($fixture).Count -eq 1) 'Expected exactly one readiness probe in the lab manifest.'
    $fixture = $probe.Replace($fixture, {param($m) $m.Groups[1].Value + "readinessProbe:" + [char]10 + $m.Groups[1].Value + '  initialDelaySeconds: 8'}, 1)
    Set-Content -LiteralPath $professionalManifest -Encoding utf8 -Value $fixture
    Invoke-LabKube @('apply', '-f', $professionalManifest)
    Invoke-LabKube @('rollout', 'status', 'deployment/rollout-demo', '--timeout=45s')
    $initial = @(Await-LabEndpoints)
    $service = Read-LabJson @('get', 'service', 'app', '-o', 'json')
    $nodes = Read-LabJson @('get', 'nodes', '-o', 'json')
    Assert-Lab (@($nodes.items).Count -eq 1) 'Capacity exercise requires exactly one owned node.'
    $cpu = [string]$nodes.items[0].status.allocatable.cpu
    if ($cpu -match '^([1-9][0-9]*)m$') { $allocatable = [long]$Matches[1] }
    elseif ($cpu -match '^([1-9][0-9]*)$') { $allocatable = [long]$Matches[1] * 1000 }
    else { throw "Unsupported node allocatable CPU format: $cpu" }
    Assert-Lab ($allocatable -ge 10) 'Node allocatable CPU cannot support the 10m probe.'
    $oversized = $allocatable + 1

    $victim = $initial[0].targetRef
    $survivor = $initial[1].targetRef
    Assert-Lab ($victim.uid -and $survivor.uid -and $victim.uid -cne $survivor.uid) 'Expected two distinct original endpoint target UIDs.'
    foreach ($target in @($victim, $survivor)) {
        $pod = Read-LabJson @('get', 'pod', $target.name, '-o', 'json')
        $ready = @($pod.status.conditions | Where-Object { $_.type -eq 'Ready' -and $_.status -eq 'True' })
        $owners = @($pod.metadata.ownerReferences | Where-Object { $_.controller -and $_.kind -eq 'ReplicaSet' })
        if ($target.kind -cne 'Pod' -or $pod.metadata.namespace -cne $labNamespace -or
            $pod.metadata.uid -cne $target.uid -or $pod.metadata.labels.app -cne 'rollout-demo' -or
            $pod.spec.nodeName -cne $nodes.items[0].metadata.name -or $ready.Count -ne 1 -or
            $owners.Count -ne 1 -or $pod.spec.containers.Count -ne 1 -or
            $pod.spec.containers[0].resources.requests.cpu -cne '10m') {
            Write-LabProbeDiagnostics $target.name
            throw 'Expected both original endpoint targets to be fixture-owned, scheduled, Ready 10m Pods.'
        }
    }
    New-OversizedCapacityProbe $oversized
    $timer = [Diagnostics.Stopwatch]::StartNew()
    do {
        $pod = Read-LabJson @('get', 'pod', 'probe-oversized', '-o', 'json')
        $scheduled = @(if ($pod.PSObject.Properties['status'] -and $pod.status.PSObject.Properties['conditions']) {
            @($pod.status.conditions | Where-Object { $_.type -eq 'PodScheduled' -and $_.status -eq 'False' })
        })
        if (@($scheduled).Count -eq 1 -and $scheduled[0].reason -eq 'Unschedulable' -and
            $scheduled[0].message -match 'Insufficient cpu') { break }
        Start-Sleep -Milliseconds 300
    } until ($timer.Elapsed.TotalSeconds -gt 15)
    if (@($scheduled).Count -ne 1 -or $scheduled[0].reason -ne 'Unschedulable' -or
        $scheduled[0].message -notmatch 'Insufficient cpu' -or $pod.status.phase -ne 'Pending' -or
        $pod.spec.PSObject.Properties['nodeName']) {
        Write-LabProbeDiagnostics 'probe-oversized'
        throw 'Expected an unbound Pending Pod rejected for insufficient CPU.'
    }
    Write-Output "Capacity: both original 10m Pods scheduled and Ready; $($oversized)m request unscheduled on $($allocatable)m allocatable."
    Read-ProfessionalService $survivor.name $service.spec.clusterIP $initial

    Write-LabObject @{
        apiVersion = 'policy/v1'; kind = 'PodDisruptionBudget'
        metadata = @{name = 'rollout-budget'}
        spec = @{minAvailable = 2; selector = @{matchLabels = @{app = 'rollout-demo'}}}
    }
    Wait-LabBudget 0
    $podPath = "/api/v1/namespaces/$labNamespace/pods/$($victim.name)/eviction"
    @{apiVersion = 'policy/v1'; kind = 'Eviction'; metadata = @{name = $victim.name; namespace = $labNamespace};
        deleteOptions = @{preconditions = @{uid = $victim.uid}}} |
        ConvertTo-Json -Depth 8 -Compress | Set-Content -LiteralPath $evictionFile -Encoding utf8
    $denied = & $kubectl --kubeconfig $kubeconfig --context $context --namespace $labNamespace --request-timeout=15s create --raw $podPath -f $evictionFile 2>&1
    $deniedCode = $LASTEXITCODE
    $deniedText = $denied | Out-String
    Assert-Lab ($deniedCode -ne 0 -and $deniedText -match 'TooManyRequests' -and
        $deniedText -match 'would violate the pod''s disruption budget') "Expected an explicit disruption-budget denial, got: $deniedText"
    $afterDenial = @(Get-LabEndpoints)
    Assert-Lab ($afterDenial.Count -eq 2 -and
        @(Compare-Object @($victim.uid, $survivor.uid) @($afterDenial | ForEach-Object { $_.targetRef.uid }) -CaseSensitive).Count -eq 0) 'Denied eviction changed ready endpoint UIDs.'
    Write-Output 'Disruption: eviction denied with both original ready endpoints unchanged.'
    Read-ProfessionalService $survivor.name $service.spec.clusterIP $afterDenial

    Set-Content -LiteralPath $patchFile -Encoding utf8 -Value '{"spec":{"minAvailable":1}}'
    Invoke-LabKube @('patch', 'pdb', 'rollout-budget', '--type=merge', '--patch-file', $patchFile)
    Wait-LabBudget 1
    Invoke-LabKube @('create', '--raw', $podPath, '-f', $evictionFile)
    $timer = [Diagnostics.Stopwatch]::StartNew()
    $sawOne = $false
    do {
        $during = @(Get-LabEndpoints)
        $ids = @($during | ForEach-Object { $_.targetRef.uid })
        Assert-Lab ($survivor.uid -cin $ids -and $ids.Count -le 2) 'Original survivor not ready in this sample, or sample had extra endpoints.'
        Read-ProfessionalService $survivor.name $service.spec.clusterIP $during
        if ($during.Count -eq 1) { $sawOne = $true }
        if ($during.Count -eq 2 -and $victim.uid -cnotin $ids -and
            @($ids | Sort-Object -Unique).Count -eq 2) { break }
        Start-Sleep -Milliseconds 400
    } until ($timer.Elapsed.TotalSeconds -gt 25)
    Assert-Lab ($sawOne -and $during.Count -eq 2 -and $survivor.uid -cin $ids -and
        $victim.uid -cnotin $ids -and @($ids | Sort-Object -Unique).Count -eq 2) 'Did not observe one serving endpoint followed by two with a replacement UID.'
    Invoke-LabKube @('wait', '--for=delete', "pod/$($victim.name)", '--timeout=35s')
    Write-Output 'PASS: PDB allowed eviction after the policy change; sampled Service responses remained healthy and a new ready endpoint replaced the original.'
}

try {
    $env:KIND_EXPERIMENTAL_PROVIDER = 'docker'
    $existing = @(& $kind get clusters)
    Assert-Lab ($LASTEXITCODE -eq 0 -and $cluster -cnotin $existing) 'Cluster inventory unavailable or generated name already in use.'
    New-Item -ItemType Directory -Path $temp | Out-Null
    $tempOwned = $true
    Set-Content -LiteralPath $config -Encoding utf8 -Value @(
        'kind: Cluster',
        'apiVersion: kind.x-k8s.io/v1alpha4',
        'networking:',
        '  apiServerAddress: "127.0.0.1"',
        'nodes:',
        '  - role: control-plane'
    )
    Set-Content -LiteralPath $patchFile -Encoding utf8 -Value '{"spec":{"template":{"spec":{"containers":[{"name":"demo","readinessProbe":{"httpGet":{"path":"/absent"}}}]}}}}'

    $creating = $true
    & $kind create cluster --name $cluster --config $config --kubeconfig $kubeconfig --image $nodeImage --wait 100s
    Assert-Lab ($LASTEXITCODE -eq 0) 'Disposable cluster bootstrap failed; no rollout evidence was produced.'
    $isolated = Read-LabJson @('config', 'view', '--minify', '-o', 'json')
    Assert-Lab ($isolated.'current-context' -ceq $context -and @($isolated.clusters).Count -eq 1 -and
        $isolated.clusters[0].cluster.server -match '^https://127\.0\.0\.1:[0-9]+$') 'Refusing to write: kubeconfig is not the newly created loopback context.'
    $versions = Read-LabJson @('version', '-o', 'json')
    Assert-Lab ($versions.clientVersion.gitVersion -eq 'v1.34.11' -and
        $versions.serverVersion.gitVersion -eq 'v1.34.11') 'Unexpected client/server version; do not count an unpinned run as verified.'
    docker exec "$cluster-control-plane" crictl pull $workloadImage
    Assert-Lab ($LASTEXITCODE -eq 0) 'Could not preload the pinned workload into the disposable node.'

    if ($Professional) {
        $labNamespace = 'training-professional'
        Invoke-ProfessionalScenario
        return
    }
    Invoke-LabKube @('apply', '-f', $manifest)
    Invoke-LabKube @('rollout', 'status', 'deployment/rollout-demo', '--timeout=40s')
    $stable = @(Await-LabEndpoints)
    $stableIds = @($stable | ForEach-Object { $_.targetRef.uid })
    $service = Read-LabJson @('get', 'service', 'app', '-o', 'json')
    Read-LabReconciliation -Endpoints $stable -Candidate $null
    Read-ServiceBody $stable[0] $service.spec.clusterIP
    Write-Output 'Baseline: two ready endpoints, ClusterIP returned healthy-v1.'

    Invoke-LabKube @('patch', 'deployment', 'rollout-demo', '--type=strategic', '--patch-file', $patchFile)
    $candidate = $null
    $deadline = [Diagnostics.Stopwatch]::StartNew()
    do {
        $pods = Read-LabJson @('get', 'pods', '-l', 'app=rollout-demo', '-o', 'json')
        $candidate = $pods.items | Where-Object {
            $_.metadata.uid -notin $stableIds -and $_.status.phase -eq 'Running' -and
            @($_.status.conditions | Where-Object { $_.type -eq 'Ready' -and $_.status -eq 'False' }).Count -eq 1
        } | Select-Object -First 1
        if ($candidate) { break }
        Start-Sleep -Milliseconds 500
    } until ($deadline.Elapsed.TotalSeconds -gt 15)
    Assert-Lab ([bool]$candidate) 'Expected a Running candidate with Ready=False.'

    $waiting = & $kubectl --kubeconfig $kubeconfig --context $context --request-timeout=15s rollout status deployment/rollout-demo --timeout=6s 2>&1
    $waitCode = $LASTEXITCODE
    Assert-Lab ($waitCode -ne 0 -and ($waiting | Out-String) -match 'timed out waiting|exceeded its progress deadline') 'Expected an unfinished or deadline-exceeded rollout, not an unrelated kubectl failure.'
    $during = @(Get-LabEndpoints)
    Assert-Lab ($during.Count -eq 2 -and
        @($during | Where-Object { $_.targetRef.uid -notin $stableIds }).Count -eq 0) 'The unready candidate received a ready Service endpoint or stable endpoints were lost.'
    Read-LabReconciliation -Endpoints $during -Candidate $candidate
    Read-ServiceBody $during[0] $service.spec.clusterIP
    Write-Output 'Failed rollout: Running / not Ready candidate has no ready endpoint, both stable endpoints still serve healthy-v1.'

    Invoke-LabKube @('rollout', 'undo', 'deployment/rollout-demo')
    Invoke-LabKube @('rollout', 'status', 'deployment/rollout-demo', '--timeout=40s')
    $restored = @(Await-LabEndpoints)
    Assert-Lab (@($restored | Where-Object { $_.targetRef.uid -eq $candidate.metadata.uid }).Count -eq 0) 'Failed candidate is still a ready endpoint.'
    Read-ServiceBody $restored[0] $service.spec.clusterIP
    Write-Output 'PASS: rollback completed, two ready endpoints and healthy-v1 restored.'
} finally {
    try {
        if ($creating) {
            & $kind delete cluster --name $cluster --kubeconfig $kubeconfig
            Assert-Lab ($LASTEXITCODE -eq 0) "Could not clean up owned cluster $cluster; inspect that exact name only."
            $remaining = @(& $kind get clusters)
            Assert-Lab ($LASTEXITCODE -eq 0 -and $cluster -cnotin $remaining) "Could not confirm cleanup of owned cluster $cluster."
        }
    } finally {
        $env:KIND_EXPERIMENTAL_PROVIDER = $providerWas
        if ($tempOwned) {
            foreach ($file in $config, $kubeconfig, $patchFile, $evictionFile, $professionalManifest) {
                if (Test-Path -LiteralPath $file -PathType Leaf) { Remove-Item -LiteralPath $file }
            }
            if ((Test-Path -LiteralPath $temp) -and !(Get-ChildItem -LiteralPath $temp -Force)) {
                Remove-Item -LiteralPath $temp
            }
        }
    }
}
