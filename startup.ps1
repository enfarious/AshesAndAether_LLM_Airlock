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

while ($true) {
	$attempt += 1
	Write-Host "[AIRLOCK] starting (attempt $attempt)..."
	& npm start
	$exitCode = $LASTEXITCODE

	# Stepwise exponential backoff to avoid tight restart loops.
	$tier = [math]::Floor(($attempt - 1) / $stepAttempts)
	$delaySeconds = [math]::Min($baseDelaySeconds * [math]::Pow(2, $tier), $maxDelaySeconds)

	Write-Host "[AIRLOCK] exited with code $exitCode. Restarting in $delaySeconds s..."
	Start-Sleep -Seconds $delaySeconds
}
