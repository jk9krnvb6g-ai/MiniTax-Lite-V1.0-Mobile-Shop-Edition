# CHANGELOG — MiniTax Lite

## [1.1.0 — Windows Production Build, Half-Page Print & Auto-Reset] (2026)

### Hotfix & Desktop Production Build
- **Half-Page Dedicated Print Template (210 × 148.5 mm)**: ออกแบบเทมเพลตครึ่งหน้า A4 แนวตั้งเฉพาะ (`16pt / 14pt / 11pt / 10pt`) ใช้พื้นที่พิมพ์ ~90–95% โดยไม่ย่อจากหน้า A4 เต็มแผ่น พร้อมค่าเริ่มต้น `A4 แนวตั้ง ต้นฉบับบน / สำเนาล่าง` และการพิมพ์เอกสารหลายฉบับพร้อมกัน (Bulk Print)
- **Auto-Reset Form & Confirmation Pipeline**: เพิ่มหน้าต่างยืนยันภาษาไทยก่อนออกเอกสารทุกครั้ง ตรวจสอบความถูกต้องและการบันทึกลง SQLite พร้อมรีเซ็ตฟอร์มอัตโนมัติสำหรับบิลถัดไปทันที
- **Windows x64 Portable Production Build (`MiniTax.exe`)**: กำหนดค่า `package.json`, `electron-builder`, `better-sqlite3` (`Data/minitax.db` WAL), `vite.config.ts` (`base: './'`), สคริปต์ `Tools/MiniTaxMaintenance.ps1` เข้ารหัส UTF-8 with BOM สำหรับ PowerShell 5.1, และ `.github/workflows/windows-portable.yml` สำหรับออกแพ็กเกจ `MiniTax_Lite_V1.1_Windows_x64_Portable.zip`

## [1.0.0 — SAM-DEV V1.3 Desktop Adaptation] (2026)

### Phase 1 — Contract Number & 5-Layout Document Printing
- **ช่อง `เลขที่สัญญา` (`contract_number` Nullable TEXT)**: เพิ่มในหน้าออกบิลใกล้ข้อมูลลูกค้า ไม่บังคับกรอก รักษาเลขศูนย์นำหน้าครบถ้วน ค้นหาย้อนหลังในหน้าประวัติได้ บันทึกใน SQLite Schema v2 และแสดงใน PDF / รายงาน Excel / หน้าพิมพ์เฉพาะเมื่อมีข้อมูล (ซ่อนอัตโนมัติเมื่อเว้นว่าง)
- **รูปแบบการพิมพ์ 5 แบบ**:
  - `A4 แนวตั้ง เต็มหน้า` (210 × 297 มม.)
  - `A4 แนวนอน ครึ่งซ้าย` (297 × 210 มม. — พื้นที่พิมพ์ 148.5 × 210 มม. ค่าเริ่มต้นสำหรับติดตั้งใหม่)
  - `A4 แนวนอน ครึ่งขวา` (297 × 210 มม. — พื้นที่พิมพ์ 148.5 × 210 มม. ด้านขวา)
  - `A4 แนวนอน ต้นฉบับและสำเนา` (ต้นฉบับซ้าย + สำเนาขวา ใช้เลขที่เอกสารเดียวกันโดยไม่สร้างรายการซ้ำ)
  - `A5 แนวตั้ง` (148 × 210 มม.)
  - รักษาค่าการพิมพ์เดิมอัตโนมัติเมื่ออัปเกรดจากเวอร์ชันก่อนหน้า

### Phase 2 — SAM-DEV V1.3 Easy Deployment Kit & Portable Architecture
- **ชุดบำรุงรักษา 7 ไฟล์ใน `Tools/`** ขับเคลื่อนด้วยเอนจินกลาง `Tools/MiniTaxMaintenance.ps1` และ `electron/maintenanceEngine.cjs`:
  - `Install_MiniTax.bat`, `Update_MiniTax.bat`, `Rollback_MiniTax.bat`, `Backup_MiniTax.bat`, `Restore_MiniTax.bat`, `Check_MiniTax.bat`, `Restart_MiniTax.bat`
  - ทำงานแบบออฟไลน์โดยไม่ต้องติดตั้ง Node.js, Git, Office, IIS, WinSW หรือสิทธิ์ Administrator และไม่แก้ Execution Policy ระดับเครื่อง
- **โครงสร้างโฟลเดอร์แบบพกพา (`MiniTax/`)** พร้อมการป้องกันโฟลเดอร์ `Data/`, `Documents/`, `Attachments/`, `Backup/`, `Reports/`, `Assets/`, `Tools/` และ `config.json`

### Phase 3 — Safe Update Verification, Rollback, Health Check & Backup/Restore
- **แหล่งอัปเดต 2 ช่องทาง**: ตรวจสอบรุ่น Release อย่างเป็นทางการจาก GitHub Releases และอัปเดตแบบออฟไลน์จากไฟล์ `.zip`
- **การยืนยันตัวตนแพ็กเกจด้วย SHA-256 + Ed25519 จริง**: ปฏิเสธไฟล์ที่ไม่ลงนาม, ถูกแก้ไข, ผิดแอป, ลดเวอร์ชัน หรือมี Path Traversal และปิดการติดตั้งอัปเดตจริงไว้เมื่อยังไม่ได้ฝังกุญแจสาธารณะผลิตจริง (ไม่จำลองผลสำเร็จ)
- **การย้อนกลับเวอร์ชัน (Rollback) และการตรวจสุขภาพระบบ**: ตรวจสอบความเข้ากันได้ของ Schema ฐานข้อมูลก่อนย้อนกลับ, รายงานสุขภาพ 3 ระดับ (`ระบบทำงานปกติ`, `มีรายการที่ต้องตรวจสอบ`, `ไม่สามารถใช้งานได้`), สำรองข้อมูลอัตโนมัติเมื่อเปิดโปรแกรม, และกู้คืนจาก `.zip` / `.json` พร้อมตรวจ SHA-256 และซิงค์เลขที่เอกสารป้องกันเลขซ้ำ
