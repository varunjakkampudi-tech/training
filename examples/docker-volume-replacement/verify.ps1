#Requires -Version 7
[CmdletBinding()]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false

function Assert-Lab([bool]$Condition, [string]$Message) {
    if (!$Condition) { throw $Message }
}

function Docker-Lab([string[]]$Arguments) {
    $result = & docker @Arguments
    if ($LASTEXITCODE -ne 0) { throw "docker $($Arguments[0]) failed (exit $LASTEXITCODE)." }
    $result
}

Assert-Lab (![bool]$env:DOCKER_HOST) 'Unset DOCKER_HOST; this fixture requires a verified local Docker host.'
$endpoint = (Docker-Lab @('context','inspect','--format','{{.Endpoints.docker.Host}}') | Out-String).Trim()
Assert-Lab ($endpoint -match '^npipe:/+\./pipe/[^/]+$') 'A local Windows Docker named pipe is required.'
$engine = (Docker-Lab @('info','--format','{{.OSType}} {{.Architecture}}') | Out-String).Trim()
Assert-Lab ($engine -eq 'linux x86_64') 'Use Docker Desktop Linux AMD64 containers.'
$context = (Docker-Lab @('context','show') | Out-String).Trim()
$builder = (Docker-Lab @('buildx','inspect',$context) | Out-String)
$builderEndpoints = @([regex]::Matches($builder, '(?m)^Endpoint:[^\r\n]*') |
    ForEach-Object { ($_.Value -replace '^Endpoint:\s*','').Trim() })
Assert-Lab ($builder -match '(?m)^Driver:\s+docker\s*$' -and $builderEndpoints.Count -eq 1 -and
    $builderEndpoints[0] -ceq $context) 'A single local Docker-driver builder matching the context is required.'
$base = 'node@sha256:be8204d4bd327363357f532187b752ff62759c31bedf98e9e18fc08c9cbd605c'
Docker-Lab @('image','inspect',$base,'--format','{{.Id}}') | Out-Null

$id = [guid]::NewGuid().ToString('N')
$label = 'io.techlearning.docker-fixture=' + $id
$prefix = 'training-docker-' + $id.Substring(0, 12)
$image = $prefix + ':lab'
$volume = $prefix + '-data'
$first = $prefix + '-first'
$second = $prefix + '-second'
$buildStarted = $false
$volumeStarted = $false
$containers = [Collections.Generic.List[string]]::new()
$http = "fetch('http://127.0.0.1:18080/' + process.argv[1], {method: process.argv[2], signal: AbortSignal.timeout(900)}).then(async r => console.log(r.status + ' ' + await r.text())).catch(() => process.exitCode = 1)"

function Probe([string]$Name, [string]$Route, [string]$Method = 'GET') {
    (Docker-Lab @('exec',$Name,'node','-e',$http,$Route,$Method) | Out-String).Trim()
}

function Await-Ready([string]$Name) {
    for ($attempt = 0; $attempt -lt 14; $attempt++) {
        try { if ((Probe $Name 'ready') -ceq '200 1000') { return } } catch {}
        Start-Sleep -Milliseconds 250
    }
    throw 'Did not prove HTTP readiness with effective UID 1000.'
}

function Start-Lab([string]$Name) {
    $containers.Add($Name)
    (Docker-Lab @('run','--detach','--name',$Name,'--label',$label,
        '--network','none','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges',
        '--memory','128m','--pids-limit','32','--mount',"type=volume,source=$volume,target=/data",$image) |
        Out-String).Trim()
}

function Confirm-Stop([string]$Name) {
    Docker-Lab @('stop','--time','5',$Name) | Out-Null
    $status = (Docker-Lab @('container','inspect','--format','{{.State.ExitCode}}',$Name) | Out-String).Trim()
    $logs = (Docker-Lab @('logs',$Name) | Out-String).Trim()
    Assert-Lab ($status -eq '0' -and $logs -ceq 'LAB_STOP_OK') 'Expected an orderly Node process stop.'
}

try {
    $buildStarted = $true
    Docker-Lab @('build','--builder',$context,'--network','none','--label',$label,'--tag',$image,$PSScriptRoot) | Out-Null
    $runtimeUser = (Docker-Lab @('image','inspect','--format','{{.Config.User}}',$image) | Out-String).Trim()
    Assert-Lab ($runtimeUser -ceq '1000:1000') 'Runtime image must declare the unprivileged user.'
    $volumeStarted = $true
    Docker-Lab @('volume','create','--label',$label,$volume) | Out-Null
    $firstId = Start-Lab $first
    Await-Ready $first
    $artifact = (Docker-Lab @('exec',$first,'node','-e',
      "console.log(require('fs').existsSync('/build/build-only.txt') ? 'present' : 'absent')") | Out-String).Trim()
    Assert-Lab ($artifact -ceq 'absent') 'Build-only marker leaked into the runtime image.'
    Assert-Lab ((Probe $first 'record') -ceq '404 not yet written') 'The new volume should start without a ticket.'
    Assert-Lab ((Probe $first 'record' 'POST') -ceq '201 training-ticket-1') 'The unprivileged process could not persist the ticket.'
    Confirm-Stop $first
    Docker-Lab @('rm',$first) | Out-Null
    $secondId = Start-Lab $second
    Assert-Lab ($firstId -ne $secondId) 'The replacement must be a different container.'
    Await-Ready $second
    Assert-Lab ((Probe $second 'record') -ceq '200 training-ticket-1') 'Persisted record did not survive replacement.'
    Confirm-Stop $second

} finally {
    foreach ($name in $containers) {
        $owner = & docker container inspect --format '{{ index .Config.Labels "io.techlearning.docker-fixture" }}' $name 2>$null
        if ($LASTEXITCODE -eq 0) {
            Assert-Lab ($owner -ceq $id) "Unowned container $name; refusing cleanup."
            Docker-Lab @('rm','-f',$name) | Out-Null
        }
    }
    if ($volumeStarted) {
        $owner = & docker volume inspect --format '{{ index .Labels "io.techlearning.docker-fixture" }}' $volume 2>$null
        if ($LASTEXITCODE -eq 0) {
            Assert-Lab ($owner -ceq $id) "Unowned volume $volume; refusing cleanup."
            Docker-Lab @('volume','rm',$volume) | Out-Null
        }
    }
    if ($buildStarted) {
        $owner = & docker image inspect --format '{{ index .Config.Labels "io.techlearning.docker-fixture" }}' $image 2>$null
        if ($LASTEXITCODE -eq 0) {
            Assert-Lab ($owner -ceq $id) "Unowned image $image; refusing cleanup."
            Docker-Lab @('image','rm',$image) | Out-Null
        }
    }
}

$leftContainers = @(Docker-Lab @('ps','-aq','--filter',"label=$label"))
$leftVolumes = @(Docker-Lab @('volume','ls','-q','--filter',"label=$label"))
$leftImages = @(Docker-Lab @('image','ls','-q','--filter',"label=$label"))
Assert-Lab (($leftContainers.Count + $leftVolumes.Count + $leftImages.Count) -eq 0) 'Labeled lab resources remain.'
Write-Output 'PASS: build-only marker absent; UID 1000; distinct container restored named-volume record; both stopped gracefully; labeled resources removed.'
