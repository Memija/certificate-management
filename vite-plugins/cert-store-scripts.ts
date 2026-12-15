export const VALID_CERT_STORES = ['Root', 'CA', 'My', 'TrustedPublisher', 'Disallowed'] as const
export type CertStoreName = (typeof VALID_CERT_STORES)[number]

export const VALID_CERT_LOCATIONS = ['CurrentUser', 'LocalMachine'] as const
export type CertStoreLocation = (typeof VALID_CERT_LOCATIONS)[number]

export function isValidCertStore(value: string): value is CertStoreName {
  return (VALID_CERT_STORES as readonly string[]).includes(value)
}

export function isValidCertLocation(value: string): value is CertStoreLocation {
  return (VALID_CERT_LOCATIONS as readonly string[]).includes(value)
}

export function buildExpiryBatchPsScript(): string {
  return `
Add-Type -AssemblyName System.Web.Extensions
$now = Get-Date
$thirtyDays = $now.AddDays(30)
$results = [System.Collections.Generic.List[object]]::new()
foreach ($loc in @('CurrentUser', 'LocalMachine')) {
    foreach ($st in @('My', 'Root', 'CA')) {
        try {
            $certs = Get-ChildItem -Path "Cert:\\\\$loc\\\\$st" -ErrorAction Stop
            foreach ($cert in $certs) {
                $isExpired = $cert.NotAfter -lt $now
                $expiringSoon = (-not $isExpired) -and ($cert.NotAfter -lt $thirtyDays)
                if ($isExpired -or $expiringSoon) {
                    [void]$results.Add(@{
                        thumbprint     = $cert.Thumbprint
                        subject        = $cert.Subject
                        issuer         = $cert.Issuer
                        notBefore      = $cert.NotBefore.ToString("o")
                        notAfter       = $cert.NotAfter.ToString("o")
                        isExpired      = $isExpired
                        isExpiringSoon = $expiringSoon
                        storeName      = $st
                        location       = $loc
                    })
                }
            }
        } catch {}
    }
}
$ser = [System.Web.Script.Serialization.JavaScriptSerializer]::new()
$ser.MaxJsonLength = 67108864
[Console]::Write($ser.Serialize($results))
exit 0
`
}

function buildCertEnumerationLoopPs(): string {
  return `
foreach ($cert in $certs) {
    try {
        $certBytes = $cert.RawData
        if (-not $certBytes) {
            $certBytes = $cert.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Cert)
        }
        $b64 = [Convert]::ToBase64String($certBytes)

        $purposes = [System.Collections.Generic.List[string]]::new()
        $exts = [System.Collections.Generic.List[object]]::new()
        $isSelfSigned = ($cert.Subject -eq $cert.Issuer)
        $hasBc = $false
        $isCA = $false

        foreach ($ext in $cert.Extensions) {
            $oidVal = $ext.Oid.Value
            $friendly = $ext.Oid.FriendlyName
            $fmt0 = try { $ext.Format(0) } catch { "" }
            if ($oidVal -eq "2.5.29.15" -or $friendly -eq "Key Usage") {
                $kuRaw = $fmt0 -replace '\\s*\\([^)]*\\)', ''
                foreach ($part in ($kuRaw -split ',')) {
                    $trimmed = $part.Trim()
                    if ($trimmed -and -not $purposes.Contains($trimmed)) { [void]$purposes.Add($trimmed) }
                }
            } elseif ($oidVal -eq "2.5.29.37" -or $friendly -eq "Enhanced Key Usage") {
                if ($ext -is [System.Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension]) {
                    foreach ($u in $ext.EnhancedKeyUsages) {
                        $trimmed = if ($u.FriendlyName) { $u.FriendlyName.Trim() } else { $u.Value }
                        if ($trimmed -and -not $purposes.Contains($trimmed)) { [void]$purposes.Add($trimmed) }
                    }
                }
            } elseif ($oidVal -eq "2.5.29.19" -or $oidVal -eq "2.5.29.10" -or $friendly -eq "Basic Constraints") {
                $hasBc = $true
                if ($ext -is [System.Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]) {
                    $isCA = [bool]$ext.CertificateAuthority
                } else {
                    $isCA = ($fmt0 -match "CA" -or $fmt0 -match "IsCertificateAuthority=True")
                }
            }

            [void]$exts.Add(@{
                name     = if ($friendly) { $friendly } else { $oidVal }
                oid      = $oidVal
                critical = $ext.Critical
                value    = $fmt0
            })
        }

        if ($purposes.Count -eq 0) { [void]$purposes.Add("General Purpose") }
        if (-not $hasBc) { $isCA = $isSelfSigned }

        $pubKeyAlg = ""
        $pubKeySize = $null
        try {
            $pubKeyAlg = $cert.PublicKey.Oid.FriendlyName
            if ($cert.PublicKey.Key) {
                $pubKeySize = $cert.PublicKey.Key.KeySize
            }
        } catch {}

        $isExpired    = $cert.NotAfter -lt $now
        $expiringSoon = (-not $isExpired) -and ($cert.NotAfter -lt $thirtyDays)
        $isRoot = $isCA -and $isSelfSigned
        $isIntermediate = $isCA -and (-not $isRoot)

        [void]$results.Add(@{
            thumbprint         = $cert.Thumbprint
            subject            = $cert.Subject
            issuer             = $cert.Issuer
            notBefore          = $cert.NotBefore.ToString("o")
            notAfter           = $cert.NotAfter.ToString("o")
            serialNumber       = $cert.SerialNumber
            signatureAlgorithm = $cert.SignatureAlgorithm.FriendlyName
            publicKeyAlgorithm = $pubKeyAlg
            publicKeySize      = $pubKeySize
            friendlyName       = $cert.FriendlyName
            purposes           = $purposes
            isRoot             = $isRoot
            isIntermediate     = $isIntermediate
            isExpired          = $isExpired
            isExpiringSoon     = $expiringSoon
            certB64            = $b64
            extensions         = $exts
        })
    } catch {}
}
`
}

export function buildLocationBatchPsBody(storeLocation: CertStoreLocation): string {
  const storeList = VALID_CERT_STORES.map((store) => `'${store}'`).join(', ')
  return `
Add-Type -AssemblyName System.Web.Extensions
$now = Get-Date
$thirtyDays = $now.AddDays(30)
$allStores = @{}
foreach ($st in @(${storeList})) {
    $results = [System.Collections.Generic.List[object]]::new()
    try {
        $certs = Get-ChildItem -Path "Cert:\\\\${storeLocation}\\\\$st" -ErrorAction Stop
${buildCertEnumerationLoopPs()}
        $allStores[$st] = @{ ok = $true; items = $results }
    } catch {
        $allStores[$st] = @{ ok = $false; error = $_.Exception.Message }
    }
}
$ser = [System.Web.Script.Serialization.JavaScriptSerializer]::new()
$ser.MaxJsonLength = 67108864
`
}
