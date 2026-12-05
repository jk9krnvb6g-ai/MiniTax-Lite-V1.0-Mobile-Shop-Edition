# การประยุกต์มาตรฐาน SAM-DEV V1.3 สำหรับ Windows Portable Desktop (`SAM_DEV_DESKTOP_ADAPTATION.md`)

เอกสารนี้อธิบายหลักการคัดเลือกและปรับใช้มาตรฐานจาก `SAM-DEV` (`EASY_DEPLOYMENT_KIT_STANDARD.md`, `EASY_DEPLOYMENT_MIGRATION_STANDARD.md`, `DEPLOYMENT_TEMPLATE.md`, `SYSTEM_UPDATE_BACKGROUND_SERVICE_STANDARD.md`) มาใช้กับ **MiniTax Lite V1.1 — Mobile Shop Edition** บน Windows Desktop แบบพกพาและทำงานออฟไลน์ 100%

## 1. สิ่งที่นำมาประยุกต์ใช้จริงกับ Desktop App
1. **การแยกส่วนโปรแกรมออกจากข้อมูลร้านค้า (Strict Data/Binary Separation)**:
   - ข้อมูลร้านค้าอยู่ใน `Data/minitax.db`, `Documents/`, `Attachments/`, `Backup/`, `Reports/`, `Assets/` และ `config.json`
   - ชุดบำรุงรักษาอยู่นอกโฟลเดอร์ทรัพยากรโปรแกรมที่ถูกแทนที่ได้ (`Tools/`)
2. **Easy Deployment Kit (`Tools/*.bat`) ขับเคลื่อนด้วย Shared Engine เดียว**:
   - สคริปต์ `.bat` ทั้ง 7 ตัวใช้ relative path พร้อม double quotes, ไม่แก้ Execution Policy ระดับเครื่อง, ไม่บังคับสิทธิ์ Admin, แสดงข้อความภาษาไทยเข้าใจง่าย และคืน Exit Code จริง
   - ใช้เอนจินกลาง `Tools/MiniTaxMaintenance.ps1` และ `System/maintenanceEngine.cjs` แทนการเขียนตรรกะซ้ำซ้อน
3. **การอัปเดตและ Rollback อย่างปลอดภัย**:
   - รองรับทั้ง GitHub Releases API (เฉพาะ Tagged Release ไม่ดึงโค้ดดิบจาก branch `main`) และ Offline ZIP
   - ตรวจสอบความสมบูรณ์ด้วย SHA-256 และลายเซ็นดิจิทัล Ed25519 จริง (ปิดการใช้งานเมื่อยังไม่ได้ตั้งค่า Public Key จริง)
   - แยกกระบวนการอัปเดต (`System/MiniTaxUpdater.exe` หรือ `MiniTax.exe --updater-mode` ที่ใช้ Runtime ภายในโดยไม่ต้องติดตั้ง Node.js ภายนอก) พร้อมตรวจสอบความเข้ากันได้ของ Schema ฐานข้อมูลก่อน Rollback
4. **การ Migration ฐานข้อมูล SQLite อย่างปลอดภัย (v1 -> v2)**:
   - เมื่อเปิดโปรแกรมที่มี `minitax.db` เดิมจาก v1 ระบบจะ `ALTER TABLE documents ADD COLUMN contract_number TEXT;` เฉพาะเมื่อยังไม่มีคอลัมน์ และบันทึกประวัติใน `schema_migrations` โดยไม่ล้างหรือทับฐานข้อมูลเดิม

## 2. สิ่งที่ตัดออกเพราะไม่เหมาะสมกับ Desktop Offline ร้านมือถือ
- **ไม่ใช้ WinSW / Windows Service**: แอป Desktop เปิด-ปิดตามการใช้งานของผู้ใช้หน้าร้าน ไม่รัน Service พื้นหลังค้างในระบบ
- **ไม่ใช้ IIS / Reverse Proxy / HTTPS Certificate Server**: ไม่เปิดพอร์ตเว็บเซิร์ฟเวอร์ในเครื่องร้านค้า
- **ไม่ใช้ SQL Server / PostgreSQL / MySQL ภายนอก**: ใช้ SQLite WAL ใน `Data/minitax.db` เพื่อให้ย้ายเครื่องและสำรองเป็นไฟล์ได้ทันที
- **ไม่บังคับเชื่อมต่ออินเทอร์เน็ต หรือ Node.js / Git บนเครื่องร้านค้า**: ฟังก์ชันออกบิล พิมพ์ PDF สำรองข้อมูล และอัปเดตแบบ Offline ZIP ทำงานได้แม้ไม่มีอินเทอร์เน็ต
