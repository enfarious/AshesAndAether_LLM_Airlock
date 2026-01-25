$ErrorActionPreference = "Stop"

Set-Location -Path $PSScriptRoot

Write-Host "[AIRLOCK] building..."
& npm run build
if ($LASTEXITCODE -ne 0) {
	Write-Host "[AIRLOCK] build failed with exit code $LASTEXITCODE"
	exit $LASTEXITCODE
}

$attempt = 0
$baseDelaySeconds = 5
$stepAttempts = 3
$maxDelaySeconds = 300
$logDir = Join-Path $PSScriptRoot "logs"
New-Item -ItemType Directory -Path $logDir -Force | Out-Null

while ($true) {
	$attempt += 1
	$stamp = Get-Date -Format "yyyyMMdd_HHmmss"
	$logFile = Join-Path $logDir "airlock_$stamp.log"
	Write-Host "[AIRLOCK] starting (attempt $attempt)..."
	Write-Host "[AIRLOCK] logging to $logFile"
	Start-Transcript -Path $logFile -Append | Out-Null
	try {
		& npm start
		$exitCode = $LASTEXITCODE
	} finally {
		Stop-Transcript | Out-Null
	}

	# Stepwise exponential backoff to avoid tight restart loops.
	$tier = [math]::Floor(($attempt - 1) / $stepAttempts)
	$delaySeconds = [math]::Min($baseDelaySeconds * [math]::Pow(2, $tier), $maxDelaySeconds)

	Write-Host "[AIRLOCK] exited with code $exitCode. Restarting in $delaySeconds s..."
	Start-Sleep -Seconds $delaySeconds
}
