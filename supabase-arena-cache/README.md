# Chia sẻ Cache Đội Hình Arena qua Supabase

## Bước 1: Tạo Project & Chạy SQL trên Supabase
1. Đăng nhập [Supabase](https://supabase.com/) và tạo 1 Project mới (chọn Region **Singapore** cho tốc độ nhanh nhất ở VN). Database password : EN4uEt7dPb5T?H@
2. Vào mục **SQL Editor** → **New query**, dán toàn bộ nội dung file `schema.sql` và bấm **Run**.

## Bước 2: Lấy Project URL và `anon` Key
1. Vào **Project Settings** → **API**.
2. Copy 2 giá trị:
   - **Project URL** (dạng `https://xxxxxxxxxxxx.supabase.co`)
   - **Project API keys → `anon` `public`**

## Bước 3: Kết nối vào Userscript
Bạn có 2 cách:
- **Cách 1 (dùng cá nhân / test nhanh):** Mở tab **🛡️ Đội Hình → ⚔️ Khắc Chế 3v3 → 🏟️ Arena**, bấm nút **`☁️ Supabase`** ngay trên thanh `🏟️ Đối thủ Arena` để dán `Project URL` và `anon key`.
- **Cách 2 (chia sẻ cho nhiều người dùng chung file `.user.js`):** Điền sẵn `SUPABASE_URL` và `SUPABASE_ANON_KEY` trong `src/main/build-userscript.js` rồi chạy `node src/main/build-userscript.js` để build lại `dragon_realm_helper.user.js`. Mọi người chỉ cần cài file `.user.js` là tự động đồng bộ cache chung, không cần tự nhập key.
