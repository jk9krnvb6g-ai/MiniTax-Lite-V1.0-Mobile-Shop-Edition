# รายงานสรุปผลการพัฒนาและตรวจสอบระบบ (`IMPLEMENTATION_REPORT.md`)
**โครงการ: MiniTax Lite V1.1 — Simple Mobile Shop Edition**

---

## 1. สรุปการปรับปรุงระบบ (V1.0 -> V1.1 Desktop Release)
1. **เฟส 1 — UX/UI สำหรับร้านมือถือ**:
   - **5 เมนูหลัก** (`หน้าหลัก`, `ออกบิล`, `ประวัติ`, `รายงาน`, `ตั้งค่า`) เรียบง่าย ไม่มีเมนูรกและไม่มีข้อความระบบซับซ้อน
   - เพิ่มช่อง **เลขที่สัญญา (`contract_number`)** (ไม่บังคับ, รักษาเลข `0` นำหน้า, ค้นหาได้, แสดงในเอกสาร/PDF เมื่อกรอก), Dialog ยืนยันก่อนออกบิลทั้ง 2 ปุ่ม และ Auto-Reset ฟอร์มหลังออกบิล
   - ตั้งค่าครั้งแรก **3 ขั้นตอน** (`1. ข้อมูลร้านค้า`, `2. ภาษีและเอกสาร`, `3. สำรองข้อมูล`)
2. **เฟส 2 — Half-Page Printing & SQLite จริง**:
   - ออกแบบ Half-Page Template (`210 × 148.5 mm`) โดยเฉพาะสำหรับ **`A4 แนวตั้ง ต้นฉบับบน / สำเนาล่าง`** (ค่าเริ่มต้น), พิมพ์ครึ่งบน/ล่าง, A4 เต็มหน้า, A5 แนวนอน และพิมพ์หลายเอกสารต่อเนื่อง
   - เชื่อมต่อ `electron/main.cjs`, `electron/preload.cjs`, `electron/schema.sql` กับ `better-sqlite3` แบบ WAL โดยตรงในโหมด Desktop (ไม่ fallback ไป Mock/LocalStorage) พร้อม `--smoke-test` และ `--updater-mode`
3. **เฟส 3 — Packaging, PowerShell BOM & Security Hardening**:
   - ปรับ `package.json`, `package-lock.json`, `vite.config.ts` (`base: './'`) และ `.github/workflows/windows-portable.yml` ให้ build `MiniTax.exe` Portable x64 บน Windows CI
   - แก้ `Tools/MiniTaxMaintenance.ps1` เป็น UTF-8 with BOM + CRLF ตรวจสอบ `MiniTax.exe` จริง และตัดการพึ่งพา `node.exe` ภายนอก
   - คงการตรวจสอบ Ed25519 Signature อย่างเข้มงวด (Production Update ถูกบล็อกจนกว่าจะกำหนด Public Key จริง)

---

## 2. ตารางผลการทดสอบ (Verification Matrix)

| หมวดการตรวจสอบ | รายการทดสอบ | สถานะ | หมายเหตุ |
| :--- | :--- | :---: | :--- |
| **Package / TypeScript / Build** | `package.json` + `package-lock.json` sync, `vite.config.ts` (`base: './'`), `npm run lint`, `npm run build` | **PASS** | ตรวจสอบบน Linux Host และยืนยัน asset relative path ใน `dist/index.html` |
| **Logic & SQLite Engine** | Unit & Integration Tests (`npm test`: VAT, PDF, Print, Issuance Workflow, PowerShell BOM, Real `better-sqlite3` WAL CRUD) | **PASS** | ทดสอบผ่านทุกชุดด้วย Node/TSX บน Linux |
| **Ed25519 Signed Update (Production)** | ติดตั้งอัปเดตแบบ Signed Release ในหน้างาน | **BLOCKED** | ปิดการใช้งานอย่างตั้งใจจนกว่าผู้ดูแลระบบจะกำหนด Public Key จริง |
| **Windows Native Build & Runtime** | `npm run electron:rebuild`, `npm run dist:win` (`MiniTax.exe`), `Tools\*.bat`, `MiniTax.exe --smoke-test` บน Windows 10/11 | **NOT RUN (Linux Host)** | สภาพแวดล้อมปัจจุบันเป็น Linux Container ต้องรันและตรวจสอบบน GitHub Actions `windows-latest` หรือเครื่อง Windows x64 |
