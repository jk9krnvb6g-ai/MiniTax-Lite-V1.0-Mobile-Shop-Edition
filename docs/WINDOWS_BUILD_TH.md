# คู่มือการสร้างแพ็กเกจ Windows 10/11 (64-bit) Portable (`WINDOWS_BUILD_TH.md`)

## 1. ความต้องการของเครื่องที่ใช้สร้างแพ็กเกจ (Build Host)
- ระบบปฏิบัติการ: **Windows 10 หรือ Windows 11 (64-bit / x64)**
- Node.js: **เวอร์ชัน 22 LTS (x64)** และ npm 10+
- รองรับ `better-sqlite3` 13.x (Node-API prebuild) หรือ Visual Studio Build Tools C++ / GitHub Actions (`windows-latest`)

---

## 2. ขั้นตอนการสร้างไฟล์ Portable บนเครื่อง Windows x64
เปิด PowerShell ในโฟลเดอร์โปรเจกต์แล้วรันคำสั่งตามลำดับ:

```powershell
# 1. ติดตั้งไลบรารีทั้งหมดตาม package-lock.json
npm ci

# 2. รันชุดทดสอบอัตโนมัติและตรวจสอบ TypeScript
npm run lint
npm test

# 3. สร้าง Production Frontend Bundle และติดตั้ง Native Deps สำหรับ Electron
npm run build
npm run electron:rebuild

# 4. สร้างแพ็กเกจ Windows x64 Portable (dist-electron/MiniTax.exe)
npm run dist:win
```

---

## 3. การสร้างแพ็กเกจอัตโนมัติผ่าน GitHub Actions
โปรเจกต์มีไฟล์ `.github/workflows/windows-portable.yml` สำหรับสร้าง `MiniTax.exe` และ `MiniTax_Lite_V1.1_Windows_x64_Portable.zip` บนเครื่องแม่ข่าย `windows-latest` พร้อมตรวจ PowerShell 5.1 BOM, ทดสอบ `Install_MiniTax.bat`, `Check_MiniTax.bat`, และ `--smoke-test` SQLite startup โดยอัตโนมัติทุกครั้งที่มีการ Push Tag `v*` หรือกดรัน `workflow_dispatch`

---

## 4. โครงสร้างโฟลเดอร์ภายใน `MiniTax_Lite_V1.1_Windows_x64_Portable.zip`
เมื่อแตกไฟล์ ZIP บนเครื่องร้านค้า จะได้โครงสร้างพร้อมใช้งานทันทีโดยไม่ต้องติดตั้ง Node.js หรือโปรแกรมเสริม:
```text
MiniTax/
├── MiniTax.exe
├── config.json
├── Data/
│   └── minitax.db
├── Documents/
├── Attachments/
├── Backup/
├── Reports/
├── Assets/
├── Tools/
└── System/
    ├── schema.sql
    ├── maintenanceEngine.cjs
    ├── updater.cjs
    ├── Recovery/
    └── Logs/
```
