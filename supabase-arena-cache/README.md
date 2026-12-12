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

---

# Nhạc Nền BGM Tùy Chỉnh (Supabase Storage)

Userscript tích hợp sẵn trình phát nhạc nền từ **Supabase Storage**, thay thế nhạc Fantasy gốc của nút `🎵 BGM: BẬT` trên HUD (vẫn giữ nguyên SFX game).

## Bước 1: Tạo Bucket `bgm` trên Supabase
Chạy đoạn SQL cuối file `schema.sql` trong **SQL Editor** (hoặc vào **Storage → New bucket**, đặt tên `bgm`, bật **Public bucket = ON**, rồi tạo policy `SELECT` cho `anon` trên `storage.objects` với điều kiện `bucket_id = 'bgm'`).

## Bước 2: Upload nhạc
1. Vào **Storage → `bgm` → Upload files**.
2. Chọn các file nhạc `.mp3`, `.ogg`, `.wav`, `.m4a` muốn phát làm nhạc nền.

## Bước 3: Sử dụng trên trang game
- Userscript sẽ **tự động tải toàn bộ danh sách nhạc** trong bucket `bgm`.
- Bấm nút **🎵** cạnh nút **🐉 Trợ Lý Rồng** (góc dưới phải) hoặc **chuột phải vào nút `🎵 BGM` trên HUD** để mở trình phát: chọn bài, chuyển bài, chỉnh âm lượng, đổi chế độ lặp (`Lặp list` / `Lặp 1` / `Ngẫu nhiên`), hoặc chuyển lại **🎼 Nhạc gốc**.
- Nút **`🎵 BGM: BẬT/TẮT`** trên HUD tự đồng bộ bật/tắt nhạc Supabase.
