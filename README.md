# Beerlao Xmas Draw 🎁

เกมสุ่มแลกของขวัญคริสต์มาส: ทุกคนลงทะเบียนผ่านลิงก์ (ชื่อ + รูปตัวเอง) แล้วพิธีกรกดสุ่มทีละคนบนจอใหญ่

- หน้าเว็บ: `public/index.html` (ใส่โลโก้ของคุณเองที่ `public/logo.png` ได้ ถ้ามี)
- หลังบ้าน: `src/worker.js` (Cloudflare Worker + Durable Object แบบ SQLite เก็บข้อมูล ไม่ต้องสร้าง D1/R2 เอง)

## ขึ้น GitHub (PowerShell)
```powershell
cd beerlao-xmas-draw
git init
git add .
git commit -m "init"
git branch -M main
git remote add origin https://github.com/<ชื่อ GitHub>/beerlao-xmas-draw.git
git push -u origin main
```
(สร้าง repo เปล่าชื่อ beerlao-xmas-draw บน GitHub ก่อน)

## Deploy บน Cloudflare
1. Dashboard → Workers & Pages → Create → Import a repository → เลือก repo นี้ → Deploy (ค่าเริ่มต้นใช้ได้เลย)
2. หลัง deploy เสร็จ ไปที่ Worker → Settings → Variables and Secrets → Add → ชนิด **Secret** ชื่อ `HOST_KEY` ค่า = รหัสพิธีกรที่คุณตั้งเอง → Deploy
3. ส่งลิงก์ `https://beerlao-xmas-draw.<subdomain>.workers.dev` ให้ทุกคนลงทะเบียน
4. พิธีกรกดปุ่ม "พิธีกร" ท้ายหน้า ใส่รหัส แล้วกด "เริ่มเกม" และ "สุ่มคนต่อไป"

ทดสอบในเครื่อง: `npm install` แล้ว `npx wrangler dev` (สร้างไฟล์ `.dev.vars` ใส่ `HOST_KEY=1234`)

## ภาษา และ เสียง
- หน้าเว็บทั้งหมดเป็นภาษาลาว ใช้ฟอนต์ Noto Sans Lao (โหลดจาก Google Fonts)
- เสียงลุ้น (กลองรัว/ตุบๆ/ติ๊กตอนสุ่ม) และเสียงแสดงความยินดี (แตรชัยชนะ/ปรบมือ/ระยิบระยับ) สังเคราะห์ด้วย WebAudio ไม่ต้องมีไฟล์เสียง
- เวลาสุ่มคงที่ประมาณ 6 วินาทีต่อช่วง ไม่ขึ้นกับจำนวนคน (ปรับได้ที่ `spinMs` / ตัวเลข 22 และ 18 ใน `animateCall` / `animateOpen`)
- มีเสียงลุ้นต่อเนื่องตั้งแต่กล่องสั่นจนถึงวินาทีเฉลย และเพลงพื้นหลังวนซ้ำ (Jingle Bells สไตล์ร็อกเร็ว ~190 BPM ปรับความเร็วที่ `BEAT` ใน index.html) ที่เบาลงเองตอนลุ้น กดปุ่ม 🎵 เพื่อปิดเพงได้
- เสียงปิดอยู่ตามค่าเริ่มต้น กดปุ่ม 🔇 มุมขวาบนเพื่อเปิด (เบราว์เซอร์บังคับให้ต้องกดก่อน) ส่วนเครื่องพิธีกรจะเปิดเสียงให้เองเมื่อกด "ເລີ່ມເກມ"/"ສຸ່ມຄົນຕໍ່ໄປ" ครั้งแรก
- ถ้าอยากให้เฉพาะจอใหญ่มีเสียง ให้คนอื่นไม่ต้องกดปุ่มเสียงบนมือถือ
- หลังเฉลยผล พลุจะขึ้นต่อเนื่องไม่หยุดจนกว่าจะเริ่มคิวถัดไป (ถ้าเปิดหน้าใหม่ระหว่างที่โชว์ผลอยู่ก็ยิงพลุให้เหมือนกัน)
