<#
.SYNOPSIS
    MiniTax Lite V2.0 (SAM-DEV V1.3 Desktop Adaptation) — Shared Windows Maintenance Engine
.DESCRIPTION
    Single shared maintenance script invoked by all 7 MiniTax *.bat launchers.
    Works offline on Windows without Administrator privileges or Node.js/Git requirements.
#>

param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("Install", "Update", "Rollback", "Backup", "Restore", "Check", "Restart")]
    [string]$Action,

    [Parameter(Mandatory = $true)]
    [string]$PortableRoot,

    [string]$PackagePath = "",
    [switch]$Silent
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$RootPath = (Resolve-Path -LiteralPath $PortableRoot).Path
$DataDir = Join-Path $RootPath "Data"
$DbFile = Join-Path $DataDir "minitax.db"
$DocsDir = Join-Path $RootPath "Documents"
$AttachDir = Join-Path $RootPath "Attachments"
$BackupDir = Join-Path $RootPath "Backup"
$ReportsDir = Join-Path $RootPath "Reports"
$AssetsDir = Join-Path $RootPath "Assets"
$SystemDir = Join-Path $RootPath "System"
$RecoveryDir = Join-Path $SystemDir "Recovery"
$LogsDir = Join-Path $SystemDir "Logs"
$ToolsDir = Join-Path $RootPath "Tools"
$ConfigFile = Join-Path $RootPath "config.json"
$LockFile = Join-Path $SystemDir "maintenance.lock"
$ExeFile = Join-Path $RootPath "MiniTax.exe"
$UpdaterExe = Join-Path $SystemDir "MiniTaxUpdater.exe"
$UpdaterCjs = Join-Path $SystemDir "updater.cjs"
$SchemaSql = Join-Path $SystemDir "schema.sql"
$EngineCjs = Join-Path $SystemDir "maintenanceEngine.cjs"

function Write-Log {
    param([string]$Level, [string]$Message)
    try {
        if (-not (Test-Path -LiteralPath $LogsDir)) {
            New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null
        }
        $logFile = Join-Path $LogsDir ("maintenance_" + (Get-Date -Format "yyyy-MM-dd") + ".log")
        $line = "[{0}] [{1}] [{2}] {3}" -f (Get-Date -Format "o"), $Level, $Action, $Message
        Add-Content -LiteralPath $logFile -Value $line -Encoding UTF8
    } catch {
        # Ignore logging failure
    }
}

function Write-ThaiBanner {
    param([string]$Title)
    Write-Host "============================================================" -ForegroundColor Cyan
    Write-Host "  MiniTax Lite V2.0 - SAM-DEV V1.3 Maintenance Kit" -ForegroundColor Cyan
    Write-Host "  $Title" -ForegroundColor White
    Write-Host "  ตำแหน่งโปรแกรม: $RootPath" -ForegroundColor Gray
    Write-Host "============================================================" -ForegroundColor Cyan
}

function Test-ValidPortableExe {
    param([string]$ExePath)
    if (-not (Test-Path -LiteralPath $ExePath -PathType Leaf)) {
        return $false
    }
    try {
        $info = Get-Item -LiteralPath $ExePath
        if ($info.Length -lt 1024) {
            return $false
        }
        $fs = [System.IO.File]::OpenRead($ExePath)
        try {
            $b0 = $fs.ReadByte()
            $b1 = $fs.ReadByte()
            return ($b0 -eq 0x4D -and $b1 -eq 0x5A)
        } finally {
            $fs.Dispose()
        }
    } catch {
        return $false
    }
}

function Get-MiniTaxDistributionInfo {
    $resourcesDir = Join-Path $RootPath "resources"
    $asarPath = Join-Path $resourcesDir "app.asar"
    $hasResources = Test-Path -LiteralPath $resourcesDir -PathType Container
    $hasAsar = Test-Path -LiteralPath $asarPath -PathType Leaf
    if ($hasResources -or $hasAsar) {
        return @{
            Mode = "UNPACKED_PORTABLE"
            IsUnpacked = $true
            ResourcesDir = $resourcesDir
            AppAsarPath = $asarPath
            HasAppAsar = $hasAsar
            LabelTh = "Fast Portable (Unpacked)"
        }
    }
    return @{
        Mode = "SINGLE_PORTABLE"
        IsUnpacked = $false
        ResourcesDir = $resourcesDir
        AppAsarPath = $asarPath
        HasAppAsar = $false
        LabelTh = "Single Portable (EXE)"
    }
}

$Utf8NoBomEncoding = New-Object System.Text.UTF8Encoding($false)

function Test-DirectoryWritable {
    param([string]$TargetDir)
    try {
        if (-not (Test-Path -LiteralPath $TargetDir)) {
            New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
        }
        $probe = Join-Path $TargetDir (".write_probe_" + [Guid]::NewGuid().ToString("N") + ".tmp")
        [System.IO.File]::WriteAllText($probe, "ok", $Utf8NoBomEncoding)
        Remove-Item -LiteralPath $probe -Force -ErrorAction SilentlyContinue
        return $true
    } catch {
        return $false
    }
}

function Ensure-PortableStructure {
    $dirs = @($RootPath, $DataDir, $DocsDir, $AttachDir, $BackupDir, $ReportsDir, $AssetsDir, $SystemDir, $RecoveryDir, $LogsDir, $ToolsDir)
    foreach ($d in $dirs) {
        if (-not (Test-Path -LiteralPath $d)) {
            New-Item -ItemType Directory -Path $d -Force | Out-Null
        }
    }

    if (-not (Test-Path -LiteralPath $ConfigFile)) {
        $defaultConfig = @{
            appName = "MiniTax Lite"
            version = "2.0.0"
            schemaVersion = 4
            edition = "Simple Mobile Shop Edition - SAM-DEV V1.3 Desktop"
            databasePath = "Data/minitax.db"
            backupPath = "Backup"
            documentsPath = "Documents"
            attachmentsPath = "Attachments"
            reportsPath = "Reports"
            assetsPath = "Assets"
            systemPath = "System"
            toolsPath = "Tools"
            defaultPrintLayout = "A4_PORTRAIT_ORIGINAL_AND_COPY"
            trustedUpdateRepo = "jk9krnvb6g-ai/MiniTax-Lite-V1.0-Mobile-Shop-Edition"
            autoBackupOnStart = $true
            autoBackupOnClose = $true
        } | ConvertTo-Json -Depth 4
        [System.IO.File]::WriteAllText($ConfigFile, $defaultConfig, $Utf8NoBomEncoding)
    }
}

function Acquire-Lock {
    if (Test-Path -LiteralPath $LockFile) {
        try {
            $existing = Get-Content -LiteralPath $LockFile -Raw -Encoding UTF8 | ConvertFrom-Json
            $age = (Get-Date) - ([datetime]::Parse($existing.createdAt))
            if ($age.TotalMinutes -lt 15) {
                throw "พบงานบำรุงรักษาอื่นกำลังทำงานอยู่ ($($existing.operation)) กรุณารอสักครู่"
            }
        } catch {
            if ($_.Exception.Message -like "*พบงานบำรุงรักษา*") { throw }
        }
    }
    $lockObj = @{
        operation = $Action
        pid = $PID
        createdAt = (Get-Date).ToString("o")
    } | ConvertTo-Json
    [System.IO.File]::WriteAllText($LockFile, $lockObj, $Utf8NoBomEncoding)
}

function Release-Lock {
    if (Test-Path -LiteralPath $LockFile) {
        Remove-Item -LiteralPath $LockFile -Force -ErrorAction SilentlyContinue
    }
}

function Get-RunningMiniTaxProcesses {
    return Get-Process -Name "MiniTax" -ErrorAction SilentlyContinue | Where-Object {
        $_.Path -eq $ExeFile -or -not $_.Path
    }
}

function Stop-MiniTaxSafely {
    $procs = Get-RunningMiniTaxProcesses
    if (-not $procs) { return }
    Write-Host "[กำลังดำเนินการ] พบโปรแกรม MiniTax กำลังเปิดอยู่ กำลังปิดอย่างปลอดภัย..." -ForegroundColor Yellow
    foreach ($p in $procs) {
        try {
            if ($p.MainWindowHandle -ne 0) {
                $null = $p.CloseMainWindow()
            }
        } catch {}
    }
    $deadline = (Get-Date).AddSeconds(10)
    while ((Get-RunningMiniTaxProcesses) -and (Get-Date) -lt $deadline) {
        Start-Sleep -Milliseconds 300
    }
    $remaining = Get-RunningMiniTaxProcesses
    if ($remaining) {
        foreach ($p in $remaining) {
            Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
        }
        Start-Sleep -Milliseconds 500
    }
}

function Get-FileSha256Hex {
    param([string]$FilePath)
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $stream = [System.IO.File]::OpenRead($FilePath)
        try {
            $hash = $sha.ComputeHash($stream)
            return ([System.BitConverter]::ToString($hash)).Replace("-", "").ToLowerInvariant()
        } finally {
            $stream.Dispose()
        }
    } finally {
        $sha.Dispose()
    }
}

function New-PortableBackupZip {
    param([string]$TriggerTag = "MANUAL")
    Ensure-PortableStructure
    $driveRoot = [System.IO.Path]::GetPathRoot($RootPath).TrimEnd('\', ':')
    $drive = Get-PSDrive -Name $driveRoot -ErrorAction SilentlyContinue
    if ($drive -and $drive.Free -lt 52428800) {
        throw "พื้นที่ว่างในดิสก์ไม่เพียงพอ (ต้องมีอย่างน้อย 50 MB)"
    }

    $beYear = (Get-Date).Year + 543
    $stamp = "{0}-{1}" -f $beYear, (Get-Date -Format "MM-dd_HHmmss")
    $zipName = if ($TriggerTag -eq "MANUAL") {
        "MiniTax_Backup_$stamp.zip"
    } else {
        "MiniTax_Backup_${TriggerTag}_$stamp.zip"
    }
    $zipPath = Join-Path $BackupDir $zipName
    $stagingDir = Join-Path $env:TEMP ("minitax_bk_" + [Guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory -Path $stagingDir -Force | Out-Null

    try {
        $manifestFiles = @()
        $foldersToCopy = @(
            @{ Name = "Data"; Path = $DataDir },
            @{ Name = "Documents"; Path = $DocsDir },
            @{ Name = "Attachments"; Path = $AttachDir }
        )

        foreach ($item in $foldersToCopy) {
            if (Test-Path -LiteralPath $item.Path) {
                $dest = Join-Path $stagingDir $item.Name
                Copy-Item -LiteralPath $item.Path -Destination $dest -Recurse -Force
                Get-ChildItem -LiteralPath $dest -Recurse -File | ForEach-Object {
                    $rel = $_.FullName.Substring($stagingDir.Length + 1).Replace('\', '/')
                    $manifestFiles += @{
                        path = $rel
                        sha256 = (Get-FileSha256Hex -FilePath $_.FullName)
                        sizeBytes = $_.Length
                    }
                }
            }
        }

        if (Test-Path -LiteralPath $ConfigFile) {
            $destCfg = Join-Path $stagingDir "config.json"
            Copy-Item -LiteralPath $ConfigFile -Destination $destCfg -Force
            $manifestFiles += @{
                path = "config.json"
                sha256 = (Get-FileSha256Hex -FilePath $destCfg)
                sizeBytes = (Get-Item -LiteralPath $destCfg).Length
            }
        }

        $manifestObj = @{
            backupFormatVersion = "1.3"
            applicationIdentifier = "com.minitax.lite.mobileshop"
            applicationVersion = "2.0.0"
            triggerType = $TriggerTag
            createdAt = (Get-Date).ToString("o")
            files = $manifestFiles
        } | ConvertTo-Json -Depth 5
        [System.IO.File]::WriteAllText((Join-Path $stagingDir "backup-manifest.json"), $manifestObj, [System.Text.Encoding]::UTF8)

        if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }
        [System.IO.Compression.ZipFile]::CreateFromDirectory($stagingDir, $zipPath, [System.IO.Compression.CompressionLevel]::Optimal, $false)

        # Verify ZIP readability immediately
        $verifyArchive = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
        $entryCount = $verifyArchive.Entries.Count
        $verifyArchive.Dispose()
        if ($entryCount -lt 1) {
            throw "ไฟล์ Backup ZIP ว่างเปล่าหรือไม่สมบูรณ์"
        }

        Write-Log -Level "INFO" -Message "สร้างและตรวจสอบไฟล์สำรอง $zipName สำเร็จ ($entryCount รายการ)"
        return $zipPath
    } finally {
        if (Test-Path -LiteralPath $stagingDir) {
            Remove-Item -LiteralPath $stagingDir -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
}

try {
    switch ($Action) {
        "Install" {
            Write-ThaiBanner -Title "ติดตั้งและเตรียมโครงสร้างโฟลเดอร์ MiniTax V2.0 (แบบพกพา)"

            if (-not (Test-ValidPortableExe -ExePath $ExeFile)) {
                $missingExeMsg = "ไม่พบ MiniTax.exe กรุณาดาวน์โหลด Windows Portable Release ไม่ใช่ Source Code ZIP"
                Write-Host "[ผิดพลาด] $missingExeMsg" -ForegroundColor Red
                Write-Log -Level "ERROR" -Message $missingExeMsg
                exit 1
            }

            Ensure-PortableStructure

            if (-not (Test-DirectoryWritable -TargetDir $DataDir)) {
                $permMsg = "ไม่สามารถเขียนไฟล์ลงในโฟลเดอร์ Data\ ได้ ($DataDir) กรุณาย้ายโปรแกรมไปยังไดรฟ์ D:\MiniTax\"
                Write-Host "[ผิดพลาด] $permMsg" -ForegroundColor Red
                Write-Log -Level "ERROR" -Message $permMsg
                exit 1
            }

            try {
                $cfgParsed = Get-Content -LiteralPath $ConfigFile -Raw -Encoding UTF8 | ConvertFrom-Json
                if (-not $cfgParsed.version) {
                    throw "ไม่พบข้อมูล version ใน config.json"
                }
            } catch {
                $cfgErr = "ไฟล์ config.json ไม่สมบูรณ์: $($_.Exception.Message)"
                Write-Host "[ผิดพลาด] $cfgErr" -ForegroundColor Red
                Write-Log -Level "ERROR" -Message $cfgErr
                exit 1
            }

            $requiredSystemFiles = @(
                $SchemaSql,
                $EngineCjs,
                $UpdaterCjs,
                (Join-Path $ToolsDir "MiniTaxMaintenance.ps1")
            )
            foreach ($reqFile in $requiredSystemFiles) {
                if (-not (Test-Path -LiteralPath $reqFile -PathType Leaf)) {
                    $missingSys = "ไม่พบไฟล์ระบบที่จำเป็น: $reqFile"
                    Write-Host "[ผิดพลาด] $missingSys" -ForegroundColor Red
                    Write-Log -Level "ERROR" -Message $missingSys
                    exit 1
                }
            }

            $exeMb = [math]::Round((Get-Item -LiteralPath $ExeFile).Length / 1MB, 1)
            $distInfo = Get-MiniTaxDistributionInfo
            if ($distInfo.IsUnpacked -and -not $distInfo.HasAppAsar) {
                $missingAsar = "ไม่พบไฟล์ resources\app.asar สำหรับรุ่น Fast Portable (Unpacked)"
                Write-Host "[ผิดพลาด] $missingAsar" -ForegroundColor Red
                Write-Log -Level "ERROR" -Message $missingAsar
                exit 1
            }
            Write-Host "[ผ่าน] ตรวจสอบ MiniTax.exe (${exeMb} MB) [โหมด: $($distInfo.LabelTh)] และไฟล์ระบบ V2.0 ครบถ้วน" -ForegroundColor Green
            Write-Host "[สำเร็จ] เตรียมโฟลเดอร์ Data, Documents, Attachments, Backup, Reports, Assets, System, Tools เรียบร้อย" -ForegroundColor Green
            if (Test-Path -LiteralPath $DbFile) {
                Write-Host "[ปกป้องข้อมูล] พบฐานข้อมูลเดิม Data\minitax.db — ระบบรักษาข้อมูลเดิมไว้ครบถ้วน" -ForegroundColor Green
            } else {
                Write-Host "[พร้อมใช้งาน] ระบบจะสร้างฐานข้อมูล minitax.db อัตโนมัติเมื่อเปิด MiniTax.exe ครั้งแรก" -ForegroundColor Yellow
            }
            Write-Log -Level "INFO" -Message "ติดตั้ง/เตรียมโครงสร้างโฟลเดอร์ MiniTax V2.0 ($($distInfo.LabelTh)) สำเร็จโดยไม่ทับข้อมูลเดิม"
            exit 0
        }

        "Check" {
            Write-ThaiBanner -Title "ตรวจสอบสุขภาพและความพร้อมระบบ MiniTax V2.0"
            $criticalCount = 0
            $warnCount = 0
            $distInfo = Get-MiniTaxDistributionInfo

            if (Test-ValidPortableExe -ExePath $ExeFile) {
                $exeMb = [math]::Round((Get-Item -LiteralPath $ExeFile).Length / 1MB, 1)
                Write-Host "  [ปกติ] พบไฟล์โปรแกรมหลัก MiniTax.exe (${exeMb} MB) [โหมด: $($distInfo.LabelTh)]" -ForegroundColor Green
                if ($distInfo.IsUnpacked) {
                    if ($distInfo.HasAppAsar) {
                        Write-Host "  [ปกติ] พบชุดรันไทม์ Fast Portable (resources\app.asar) พร้อมเปิดใช้งานเร็ว" -ForegroundColor Green
                    } else {
                        Write-Host "  [ผิดปกติ] โฟลเดอร์ resources\ ขาดไฟล์ app.asar กรุณาแตกไฟล์ Fast Portable ZIP ใหม่" -ForegroundColor Red
                        $criticalCount++
                    }
                }
            } else {
                Write-Host "  [ผิดปกติ] ไม่พบ MiniTax.exe กรุณาดาวน์โหลด Windows Portable Release ไม่ใช่ Source Code ZIP" -ForegroundColor Red
                $criticalCount++
            }

            if (Test-DirectoryWritable -TargetDir $DataDir) {
                Write-Host "  [ปกติ] โฟลเดอร์ Data\ พร้อมสำหรับอ่าน/เขียนฐานข้อมูล" -ForegroundColor Green
            } else {
                Write-Host "  [ผิดปกติ] ไม่สามารถเขียนไฟล์ในโฟลเดอร์ Data\" -ForegroundColor Red
                $criticalCount++
            }

            if (Test-Path -LiteralPath $DbFile) {
                $dbSizeKb = [math]::Round((Get-Item -LiteralPath $DbFile).Length / 1KB, 1)
                Write-Host "  [ปกติ] พบฐานข้อมูล Data\minitax.db (${dbSizeKb} KB)" -ForegroundColor Green
            } else {
                Write-Host "  [รอตรวจสอบ] ยังไม่พบ Data\minitax.db (จะสร้างเมื่อเปิดใช้งานครั้งแรก)" -ForegroundColor Yellow
                $warnCount++
            }

            if (Test-Path -LiteralPath $ConfigFile) {
                try {
                    $cfgParsed = Get-Content -LiteralPath $ConfigFile -Raw -Encoding UTF8 | ConvertFrom-Json
                    Write-Host "  [ปกติ] พบไฟล์ตั้งค่า config.json (v$($cfgParsed.version))" -ForegroundColor Green
                } catch {
                    Write-Host "  [ผิดปกติ] ไฟล์ config.json รูปแบบ JSON ไม่ถูกต้อง" -ForegroundColor Red
                    $criticalCount++
                }
            } else {
                Write-Host "  [รอตรวจสอบ] ยังไม่พบ config.json (สามารถรัน Install_MiniTax.bat เพื่อสร้างค่าเริ่มต้น)" -ForegroundColor Yellow
                $warnCount++
            }

            if ((Test-Path -LiteralPath $SchemaSql) -and (Test-Path -LiteralPath $EngineCjs) -and (Test-Path -LiteralPath $UpdaterCjs)) {
                Write-Host "  [ปกติ] ไฟล์โครงสร้างฐานข้อมูลและชุดบำรุงรักษาใน System\ ครบถ้วน" -ForegroundColor Green
            } else {
                Write-Host "  [ผิดปกติ] ไฟล์ในโฟลเดอร์ System\ ไม่ครบถ้วน" -ForegroundColor Red
                $criticalCount++
            }

            if (Test-Path -LiteralPath $LockFile) {
                Write-Host "  [รอตรวจสอบ] พบไฟล์ล็อกค้าง System\maintenance.lock" -ForegroundColor Yellow
                $warnCount++
            } else {
                Write-Host "  [ปกติ] ไม่มีงานบำรุงรักษาค้าง" -ForegroundColor Green
            }

            $driveRoot = [System.IO.Path]::GetPathRoot($RootPath).TrimEnd('\', ':')
            $drive = Get-PSDrive -Name $driveRoot -ErrorAction SilentlyContinue
            if ($drive) {
                $freeMb = [math]::Round($drive.Free / 1MB, 0)
                if ($freeMb -lt 100) {
                    Write-Host "  [รอตรวจสอบ] พื้นที่ว่างดิสก์เหลือ ${freeMb} MB (แนะนำ >= 100 MB)" -ForegroundColor Yellow
                    $warnCount++
                } else {
                    Write-Host "  [ปกติ] พื้นที่ว่างดิสก์ ${freeMb} MB" -ForegroundColor Green
                }
            }

            $bkCount = if (Test-Path -LiteralPath $BackupDir) { @(Get-ChildItem -LiteralPath $BackupDir -Filter "MiniTax_Backup_*").Count } else { 0 }
            if ($bkCount -gt 0) {
                Write-Host "  [ปกติ] พบไฟล์สำรองข้อมูลใน Backup\ จำนวน $bkCount ไฟล์" -ForegroundColor Green
            } else {
                Write-Host "  [รอตรวจสอบ] ยังไม่มีไฟล์สำรองข้อมูลใน Backup\" -ForegroundColor Yellow
                $warnCount++
            }

            Write-Host ""
            if ($criticalCount -gt 0) {
                Write-Host "สรุปสถานะระบบ: ไม่สามารถใช้งานได้" -ForegroundColor Red
                Write-Log -Level "ERROR" -Message "ผลการตรวจสุขภาพ: ไม่สามารถใช้งานได้ ($criticalCount ข้อผิดพลาด)"
                exit 2
            } elseif ($warnCount -gt 0) {
                Write-Host "สรุปสถานะระบบ: มีรายการที่ต้องตรวจสอบ ($warnCount รายการ)" -ForegroundColor Yellow
                Write-Log -Level "WARN" -Message "ผลการตรวจสุขภาพ: มีรายการที่ต้องตรวจสอบ ($warnCount)"
                exit 0
            } else {
                Write-Host "สรุปสถานะระบบ: ระบบทำงานปกติ" -ForegroundColor Green
                Write-Log -Level "INFO" -Message "ผลการตรวจสุขภาพ: ระบบทำงานปกติ"
                exit 0
            }
        }

        "Backup" {
            Write-ThaiBanner -Title "สำรองข้อมูลฐานข้อมูล เอกสาร PDF และไฟล์แนบ (ZIP)"
            Acquire-Lock
            $running = Get-RunningMiniTaxProcesses
            if ($running) {
                Write-Host "[คำแนะนำ] โปรแกรม MiniTax กำลังเปิดอยู่ ควรปิดโปรแกรมก่อนเพื่อให้ SQLite WAL สมบูรณ์ 100%" -ForegroundColor Yellow
            }
            $zipOut = New-PortableBackupZip -TriggerTag "MANUAL"
            Write-Host "[สำเร็จ] สร้างไฟล์สำรองข้อมูลเรียบร้อย: $zipOut" -ForegroundColor Green
            Release-Lock
            exit 0
        }

        "Restore" {
            Write-ThaiBanner -Title "กู้คืนข้อมูลจากไฟล์สำรอง MiniTax"
            if (-not $PackagePath) {
                $PackagePath = Read-Host "กรุณาระบุพาธของไฟล์สำรอง (.zip)"
            }
            $PackagePath = $PackagePath.Trim('"')
            if (-not $PackagePath -or -not (Test-Path -LiteralPath $PackagePath)) {
                Write-Host "[ล้มเหลว] ไม่พบไฟล์สำรองที่ระบุ: $PackagePath" -ForegroundColor Red
                exit 1
            }

            Acquire-Lock
            Stop-MiniTaxSafely

            $extractDir = Join-Path $env:TEMP ("minitax_restore_" + [Guid]::NewGuid().ToString("N"))
            New-Item -ItemType Directory -Path $extractDir -Force | Out-Null
            try {
                [System.IO.Compression.ZipFile]::ExtractToDirectory($PackagePath, $extractDir)

                $manifestPath = Join-Path $extractDir "backup-manifest.json"
                if (Test-Path -LiteralPath $manifestPath) {
                    $manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
                    foreach ($f in $manifest.files) {
                        $candidate = Join-Path $extractDir ($f.path.Replace('/', '\'))
                        if (-not (Test-Path -LiteralPath $candidate)) {
                            throw "ไฟล์ในชุดสำรองไม่ครบถ้วน: $($f.path)"
                        }
                        if ($f.sha256) {
                            $actualHash = Get-FileSha256Hex -FilePath $candidate
                            if ($actualHash -ne $f.sha256.ToLowerInvariant()) {
                                throw "ตรวจพบไฟล์เสียหายหรือไม่ตรงกับ SHA-256: $($f.path)"
                            }
                        }
                    }
                    Write-Host "[ผ่าน] ตรวจสอบความสมบูรณ์ SHA-256 ของไฟล์สำรองครบถ้วน" -ForegroundColor Green
                }

                Write-Host "[ปลอดภัย] กำลังสำรองข้อมูลปัจจุบันก่อนกู้คืน (Pre-Restore Safety Backup)..." -ForegroundColor Yellow
                $preBackup = New-PortableBackupZip -TriggerTag "PRE_RESTORE"
                Write-Host "  สำรองข้อมูลเดิมไว้ที่: $preBackup" -ForegroundColor Gray

                foreach ($sub in @("Data", "Documents", "Attachments")) {
                    $srcSub = Join-Path $extractDir $sub
                    $dstSub = Join-Path $RootPath $sub
                    if (Test-Path -LiteralPath $srcSub) {
                        if (-not (Test-Path -LiteralPath $dstSub)) {
                            New-Item -ItemType Directory -Path $dstSub -Force | Out-Null
                        }
                        Copy-Item -LiteralPath (Join-Path $srcSub "*") -Destination $dstSub -Recurse -Force -ErrorAction SilentlyContinue
                    }
                }
                $srcCfg = Join-Path $extractDir "config.json"
                if (Test-Path -LiteralPath $srcCfg) {
                    Copy-Item -LiteralPath $srcCfg -Destination $ConfigFile -Force
                }

                Write-Log -Level "INFO" -Message "กู้คืนข้อมูลจาก $PackagePath สำเร็จ (สำรองก่อนกู้คืนที่ $preBackup)"
                Write-Host "[สำเร็จ] กู้คืนข้อมูลเรียบร้อย กรุณาเปิดโปรแกรม MiniTax เพื่อตรวจสอบและซิงค์เลขที่เอกสาร" -ForegroundColor Green
            } finally {
                if (Test-Path -LiteralPath $extractDir) {
                    Remove-Item -LiteralPath $extractDir -Recurse -Force -ErrorAction SilentlyContinue
                }
                Release-Lock
            }
            exit 0
        }

        "Update" {
            Write-ThaiBanner -Title "อัปเดตโปรแกรม MiniTax อย่างปลอดภัย (Offline ZIP)"
            if (-not $PackagePath) {
                $PackagePath = Read-Host "กรุณาระบุพาธของไฟล์อัปเดต (.zip)"
            }
            $PackagePath = $PackagePath.Trim('"')
            if (-not $PackagePath -or -not (Test-Path -LiteralPath $PackagePath)) {
                Write-Host "[ล้มเหลว] ไม่พบไฟล์อัปเดตที่ระบุ: $PackagePath" -ForegroundColor Red
                exit 1
            }

            Acquire-Lock
            try {
                $distInfo = Get-MiniTaxDistributionInfo
                if (Test-Path -LiteralPath $UpdaterExe) {
                    Stop-MiniTaxSafely
                    $null = New-PortableBackupZip -TriggerTag "PRE_UPDATE"
                    & $UpdaterExe --mode update --root $RootPath --package $PackagePath --dist-mode $distInfo.Mode
                    $code = $LASTEXITCODE
                    Release-Lock
                    exit $code
                } elseif ((Test-ValidPortableExe -ExePath $ExeFile) -and (Test-Path -LiteralPath $UpdaterCjs)) {
                    Stop-MiniTaxSafely
                    $null = New-PortableBackupZip -TriggerTag "PRE_UPDATE"
                    & $ExeFile --updater-mode --mode update --root $RootPath --package $PackagePath --dist-mode $distInfo.Mode
                    $code = $LASTEXITCODE
                    Release-Lock
                    exit $code
                } else {
                    Write-Host "[ปิดใช้งานเพื่อความปลอดภัย] ระบบปิดการติดตั้งอัปเดตจริงไว้ชั่วคราว เนื่องจากยังไม่ได้ตั้งค่า Trusted Ed25519 Public Key หรือไม่พบตัวอัปเดตที่ลงนาม" -ForegroundColor Yellow
                    Write-Log -Level "WARN" -Message "ปฏิเสธการอัปเดต $PackagePath เนื่องจากยังไม่มีกุญแจลายเซ็นดิจิทัลรุ่นผลิตจริง"
                    Release-Lock
                    exit 3
                }
            } catch {
                Write-Host "[ผิดพลาด] $($_.Exception.Message)" -ForegroundColor Red
                Release-Lock
                exit 1
            }
        }

        "Rollback" {
            Write-ThaiBanner -Title "ย้อนกลับเวอร์ชันโปรแกรม MiniTax (ไม่ทับฐานข้อมูล)"
            Acquire-Lock
            try {
                $distInfo = Get-MiniTaxDistributionInfo
                if (Test-Path -LiteralPath $UpdaterExe) {
                    Stop-MiniTaxSafely
                    & $UpdaterExe --mode rollback --root $RootPath --dist-mode $distInfo.Mode
                    $code = $LASTEXITCODE
                    Release-Lock
                    exit $code
                } elseif ((Test-ValidPortableExe -ExePath $ExeFile) -and (Test-Path -LiteralPath $UpdaterCjs)) {
                    Stop-MiniTaxSafely
                    & $ExeFile --updater-mode --mode rollback --root $RootPath --dist-mode $distInfo.Mode
                    $code = $LASTEXITCODE
                    Release-Lock
                    exit $code
                }

                $candidates = @(Get-ChildItem -LiteralPath $RecoveryDir -Directory -ErrorAction SilentlyContinue)
                if ($candidates.Count -eq 0) {
                    Write-Host "[ไม่พบข้อมูลย้อนกลับ] ยังไม่มีสำเนาโปรแกรมเวอร์ชันก่อนหน้าใน System\Recovery\" -ForegroundColor Yellow
                    Release-Lock
                    exit 1
                }
                Write-Host "[คำแนะนำ] พบชุดสำรอง $($candidates.Count) รายการ กรุณาตรวจสอบความเข้ากันได้ของ Schema ฐานข้อมูลผ่านหน้าตั้งค่าของโปรแกรม MiniTax" -ForegroundColor Yellow
                Release-Lock
                exit 4
            } catch {
                Release-Lock
                Write-Host "[ผิดพลาด] $($_.Exception.Message)" -ForegroundColor Red
                exit 1
            }
        }

        "Restart" {
            Write-ThaiBanner -Title "รีสตาร์ทเฉพาะโปรแกรม MiniTax (ไม่รีสตาร์ท Windows)"
            Stop-MiniTaxSafely
            if (Test-ValidPortableExe -ExePath $ExeFile) {
                Start-Process -FilePath $ExeFile -WorkingDirectory $RootPath
                Write-Log -Level "INFO" -Message "รีสตาร์ทโปรแกรม MiniTax.exe สำเร็จ"
                Write-Host "[สำเร็จ] เปิดโปรแกรม MiniTax.exe ใหม่เรียบร้อย" -ForegroundColor Green
                exit 0
            } else {
                Write-Host "[ผิดพลาด] ไม่พบ MiniTax.exe กรุณาดาวน์โหลด Windows Portable Release ไม่ใช่ Source Code ZIP" -ForegroundColor Red
                exit 1
            }
        }
    }
} catch {
    Release-Lock
    Write-Log -Level "ERROR" -Message $_.Exception.Message
    Write-Host "[ข้อผิดพลาด] $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
