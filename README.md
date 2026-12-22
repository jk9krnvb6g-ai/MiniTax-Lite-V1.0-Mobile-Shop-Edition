# MiniTax Lite V2.0 — Mobile Shop Edition (SAM-DEV V1.3 Desktop Adaptation)
**โปรแกรมออกใบกำกับภาษี ใบเสร็จรับเงิน และจัดการภาษีสำหรับร้านขายโทรศัพท์มือถือ (Windows Desktop Portable)**

MiniTax Lite V2.0 (เวอร์ชัน 2.0.0 · Database Schema v4) ออกแบบมาเพื่อร้านขายโทรศัพท์มือถือและอุปกรณ์เสริมโดยเฉพาะ ใช้งานแบบ Offline-First บนเครื่องร้านค้าโดยไม่ต้องติดตั้ง Node.js, Git, Microsoft Office, Windows Service, IIS หรือ Database Server แยกต่างหาก

---

## โครงสร้างเมนูหลัก 5 เมนู (Simplified Navigation)
1. **หน้าหลัก** — การ์ด KPI แบบคลิกดูรายละเอียดได้ (`ยอดขาย`, `มูลค่าก่อนภาษี`, `ภาษีขาย`, `จำนวนเอกสาร`, `เอกสารยกเลิก/ซ่อน/ฉบับร่าง`, `จำนวนลูกค้า`), กราฟยอดขายและสัดส่วนประเภทเอกสารแบบโต้ตอบ, `สินค้าขายดี` และ `แบรนด์ขายดี` พร้อม **Detail Modal** แสดงรายการจริงและส่งออก Excel/PDF/พิมพ์ได้ทันที
2. **ออกบิล** — ออกเอกสารจบในหน้าเดียว พร้อมกล่องยืนยันก่อนออกเอกสาร และรีเซ็ตฟอร์มอัตโนมัติสำหรับบิลถัดไป รองรับช่อง **`เลขที่สัญญา`** (ไม่บังคับกรอก เก็บเลขศูนย์นำหน้าครบ และซ่อนจากเอกสารพิมพ์เมื่อไม่ได้กรอก), ค้นหาลูกค้าเดิมอัตโนมัติ, ตารางสินค้า 4 คอลัมน์หลัก พร้อมส่วนขยายรายละเอียดมือถือ (`IMEI 1`, `IMEI 2`, `Serial`, `ความจุ`, `สี`, `การรับประกัน`)
3. **ประวัติ** — ค้นหาเลขบิล **เลขที่สัญญา** ชื่อลูกค้า เบอร์โทร หรือ IMEI ในช่องเดียว ตารางมาตรฐานพร้อม `เปิดดู`, `แก้ไข`, `พิมพ์`, `PDF`, การพิมพ์หลายเอกสารพร้อมกัน (Bulk Print), Soft Delete / Restore, และ Audit History Timeline
4. **รายงาน** — `สรุปยอดขาย` พร้อม Smart Filter (`ActiveFilterChips`, กรองแบรนด์/รุ่น/RAM/ความจุ/สี/ลูกค้า/วิธีชำระเงิน/ช่วงวันที่), กราฟคลิกดูรายละเอียดได้ผ่าน **Detail Modal**, `ภาษีซื้อและภาษีขาย`, และ `ส่งเอกสารให้สำนักงานบัญชี` (ไฟล์ ZIP รวม Excel พร้อมคอลัมน์เลขที่สัญญา และไฟล์ PDF จริง)
5. **ตั้งค่า** — 5 หมวดชัดเจน: `ข้อมูลร้านค้า`, `เอกสารและการพิมพ์` (5 รูปแบบ A4 แนวตั้ง ค่าเริ่มต้น **A4 แนวตั้ง ต้นฉบับบน / สำเนาล่าง**), `สำรองและกู้คืนข้อมูล`, `อัปเดตโปรแกรม` (GitHub Releases + Offline ZIP พร้อมตรวจสอบลายเซ็น Ed25519, การป้องกันข้อมูลร้านค้าเดิม, และการย้อนกลับเวอร์ชัน), และ `ตั้งค่าขั้นสูง` (ตรวจสุขภาพระบบและรีสตาร์ทโปรแกรมอย่างปลอดภัย)

---

## รูปแบบการพิมพ์ที่รองรับ (5 Layouts — A4 Portrait)
- `A4 แนวตั้ง ต้นฉบับบน / สำเนาล่าง` (210 × 297 มม. — ครึ่งบน 210 × 148.5 มม. ต้นฉบับ + ครึ่งล่าง 210 × 148.5 มม. สำเนา — **ค่าเริ่มต้นสำหรับติดตั้งใหม่**)
- `A4 แนวตั้ง ครึ่งบน` (210 × 297 มม. — พิมพ์เฉพาะครึ่งบน 210 × 148.5 มม.)
- `A4 แนวตั้ง ครึ่งล่าง` (210 × 297 มม. — พิมพ์เฉพาะครึ่งล่าง 210 × 148.5 มม.)
- `A4 แนวตั้ง เต็มหน้า` (210 × 297 มม.)
- `A4 แนวตั้ง 2 เอกสารต่อหน้า (สำหรับพิมพ์หลายบิล)` (บน/ล่าง 2 บิลต่อแผ่น A4)
*(หมายเหตุ: ยังคงรองรับการเปิดเอกสารย้อนหลังหรือเลย์เอาต์เดิม เช่น A4 แนวนอน / A5 อย่างสมบูรณ์)*

---

## โครงสร้างโฟลเดอร์แบบพกพา (Portable Directory Structure)
```text
MiniTax/
├── MiniTax.exe
├── Data/
│   └── minitax.db
├── Documents/
├── Attachments/
├── Backup/
├── Reports/
├── Assets/
├── System/
│   ├── MiniTaxUpdater.exe (หรือ updater.cjs)
│   ├── maintenanceEngine.cjs
│   ├── Recovery/
│   └── Logs/
├── Tools/
│   ├── MiniTaxMaintenance.ps1
│   ├── Install_MiniTax.bat
│   ├── Update_MiniTax.bat
│   ├── Rollback_MiniTax.bat
│   ├── Backup_MiniTax.bat
│   ├── Restore_MiniTax.bat
│   ├── Check_MiniTax.bat
│   └── Restart_MiniTax.bat
└── config.json
```

---

## คำสั่งสำหรับนักพัฒนา (Build & Test Scripts)
```bash
# รันระบบโหมดพัฒนา (Web Preview Port 3000)
npm run dev

# รันชุดทดสอบอัตโนมัติ (Unit Tests)
npm test

# ตรวจสอบ TypeScript และสร้าง Production Bundle
npm run lint
npm run build

# รันโปรแกรมโหมด Windows Desktop (Electron)
npm run electron:dev

# สร้างแพ็กเกจ Windows x64 Portable
npm run dist:win
```

---

## เอกสารคู่มือเพิ่มเติมในโฟลเดอร์ `docs/`
- [`docs/SAM_DEV_DESKTOP_ADAPTATION.md`](docs/SAM_DEV_DESKTOP_ADAPTATION.md) — สถาปัตยกรรมการประยุกต์ใช้ SAM-DEV V1.3 สำหรับ Windows Portable Desktop
- [`docs/EASY_DEPLOYMENT_TH.md`](docs/EASY_DEPLOYMENT_TH.md) — คู่มือการติดตั้งและใช้ชุดสคริปต์ `.bat` ทั้ง 7 ตัว
- [`docs/UPDATE_ROLLBACK_TH.md`](docs/UPDATE_ROLLBACK_TH.md) — คู่มือการอัปเดตออนไลน์/ออฟไลน์ และการย้อนกลับเวอร์ชันอย่างปลอดภัย
- [`docs/BACKUP_RESTORE_TH.md`](docs/BACKUP_RESTORE_TH.md) — คู่มือการสำรองและกู้คืนข้อมูล (ZIP + SHA-256)
- [`docs/USER_GUIDE_TH.md`](docs/USER_GUIDE_TH.md) — คู่มือการใช้งานหน้าร้านฉบับภาษาไทย
- [`docs/WINDOWS_BUILD_TH.md`](docs/WINDOWS_BUILD_TH.md) — คู่มือการสร้างไฟล์ติดตั้งและ Portable ZIP สำหรับ Windows 10/11 (64-bit)
