$ErrorActionPreference = "Stop"

Set-Location -Path $PSScriptRoot

$attempt = 0
$baseDelaySeconds = 5
$stepAttempts = 3
$maxDelaySeconds = 300
$logDir = Join-Path $PSScriptRoot "logs"
New-Item -ItemType Directory -Path $logDir -Force | Out-Null

while ($true) {
	$attempt += 1
	$stamp = Get-Date -Format "yyyyMMdd_HHmmss"
	$logFile = Join-Path $logDir "airlock_dev_$stamp.log"
	Write-Host "[AIRLOCK] starting dev (attempt $attempt)..."
	Write-Host "[AIRLOCK] logging to $logFile"
	Start-Transcript -Path $logFile -Append | Out-Null
	try {
		& npm run dev
		$exitCode = $LASTEXITCODE
	} finally {
		Stop-Transcript | Out-Null
	}

	# Clean exit (code 0) = intentional shutdown — typically the
	# cross-service /shutdown broadcast firing process.exit(0) inside
	# index.ts. Don't restart; the rest of the stack is going down too.
	# Non-zero exits = crash, keep the reconnect loop running.
	if ($exitCode -eq 0) {
		Write-Host "[AIRLOCK] clean exit (code 0) - intentional shutdown, not restarting." -ForegroundColor Green
		break
	}

	# Stepwise exponential backoff to avoid tight restart loops.
	$tier = [math]::Floor(($attempt - 1) / $stepAttempts)
	$delaySeconds = [math]::Min($baseDelaySeconds * [math]::Pow(2, $tier), $maxDelaySeconds)

	Write-Host "[AIRLOCK] dev exited with code $exitCode. Restarting in $delaySeconds s..."
	Start-Sleep -Seconds $delaySeconds
}
