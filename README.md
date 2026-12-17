# Hội Xuân — Web Game Ngày Tết (Vercel + Supabase + VieNeu v4)

Ứng dụng web chơi 4 trò chơi ngày Tết cùng gia đình và bạn bè ngay trên điện thoại (**Bầu Cua Tôm Cá**, **Lô Tô Đầy Đủ 9 Hàng — 45 & 90 Số**, **Xì Dách**, **Bài Cào 3 Cây**), đồ hoạ Đông Hồ đương đại, có sổ điểm tổng hợp tự chia tiền (kèm **VietQR**), giọng đọc **VieNeu v4** rao Lô Tô & gọi tên người chơi, và **Chế độ Màn Hình Lớn (`/tv/:code`)**.

Tối ưu riêng cho điện thoại cả **màn hình dọc lẫn xoay ngang**, chạy mượt trên **Vercel (gói Hobby miễn phí) + Supabase (Postgres + Realtime Broadcast)**, đồng thời vẫn chạy offline trên Wi-Fi nhà qua SSE nếu chưa cấu hình Supabase.

---

## Hướng dẫn tự kết nối Supabase & Deploy lên Vercel

### Bước 1: Tạo dự án Supabase và chạy Schema SQL
1. Vào [supabase.com/dashboard](https://supabase.com/dashboard) → tạo Project mới (chọn region **Singapore `ap-southeast-1`** để ping thấp nhất ở Việt Nam).
2. Mở **SQL Editor** → **New query** → dán toàn bộ file [`supabase/schema.sql`](supabase/schema.sql) và bấm **Run**.
   - File này tạo 2 bảng `public.rooms` và `public.round_history`, bật **RLS** khoá quyền đọc trực tiếp từ trình duyệt để chống soi bài, và cấp quyền riêng cho `service_role`.

### Bước 2: Lấy các khóa API
- **Supabase** (`Project Settings → API Keys`):
  - `SUPABASE_URL`: Project URL (`https://xxxx.supabase.co`)
  - `SUPABASE_SECRET_KEY`: Secret key (`sb_secret_...` — hoặc `service_role`)
  - `SUPABASE_PUBLISHABLE_KEY`: Publishable key (`sb_publishable_...` — hoặc `anon public`)
- **VieNeu v4** (`vieneu.io → Developer → API Keys`, tuỳ chọn để bật gọi tên người chơi trực tiếp):
  - `VIENEU_API_KEY`: `vn_sk_...`
  - `VIENEU_VOICE`: `tram-anh` *(gợi ý: `tram-anh`, `mai-be-phuong`, `adam-top-top`, `the-anh`, `chau-thao`, `ban-mai`)*

### Bước 3: Deploy lên Vercel
1. Vào [vercel.com/new](https://vercel.com/new) → **Import** repo GitHub của bạn (giữ nguyên Framework Preset là **Vite**).
2. Vào **Environment Variables**, thêm 5 biến ở Bước 2 (`SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `VIENEU_API_KEY`, `VIENEU_VOICE`).
3. Bấm **Deploy**!
4. Sau khi deploy xong, mở `https://<domain-cua-ban>.vercel.app/api/health` — thấy `{"ok":true,"storage":"supabase","realtime":"supabase"}` là hoàn tất.

---

## Chạy trên máy cá nhân / Wi-Fi nhà
- **Có Supabase + VieNeu**: tạo `.env.local` từ `.env.example`, điền 5 biến rồi chạy `npm run build` và `npm start`.
- **Offline Wi-Fi nhà (không cần `.env.local`)**: nháy đúp [`start-tet.bat`](start-tet.bat) hoặc chạy `npm start`.

## Lệnh phát triển
- `npm run dev` — Chạy môi trường dev (API Express + Vite HMR)
- `npm run generate:voices` — Tạo lại trọn bộ 102 file MP3 mặc định bằng VieNeu v4 (`--list-voices` để xem giọng gợi ý)
- `npm test` — Chạy kiểm thử tự động toàn bộ 4 game, vé Lô Tô 9×9 song sinh, zero-sum & giọng đọc
- `npm run typecheck` — Kiểm tra TypeScript cho cả client, server & `api/index.ts`
- `npm run build` — Build bản production
