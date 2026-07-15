# Hướng dẫn sử dụng Poke Bot

## 1. Cấu hình lần đầu

### 1.1. Cấu hình profiles.json

Mở file `profiles.json` trong thư mục chứa app, thêm danh sách tài khoản:

```json
[
    { "id": 1, "name": "acc1", "discordUserId": "123456789012345678" },
    { "id": 2, "name": "acc2", "discordUserId": "987654321098765432" }
]
```

- **id**: số thứ tự (duy nhất)
- **name**: tên hiển thị trong app và log
- **discordUserId**: User ID Discord (lấy từ Settings → Advanced → Developer Mode → Right-click user → Copy ID)

### 1.2. Chạy app lần đầu

Chạy file `Poke Bot.exe`. Cửa sổ đăng nhập hiện ra → nhập **Token** (do admin cấp) → vào giao diện chính.

### 1.3. Đăng nhập Discord

Bấm **▶ Start** cho từng profile → webview Discord mở ra → đăng nhập tài khoản Discord tương ứng vào kênh chat có Poke bot. Nên dùng kênh riêng (private channel) để tránh bị người khác làm nhiễu.

### 1.4 Cấu hình Settings (⚙)

Bấm nút **⚙ Settings** → điền thông tin:

| Mục | Bắt buộc | Mô tả |
|-----|----------|-------|
| **Discord Webhook URL** | Không | URL webhook Discord để nhận thông báo bắt Pokémon |
| **Telegram Bot Token** | Khuyên dùng | Token bot Telegram để gửi ảnh captcha khi AI hết lượt thử |
| **Telegram Chat ID** | Khuyên dùng | ID chat Telegram (thường là số âm, VD: `-1001234567890`) |

Sau khi điền xong, bấm **Discord** / **Telegram** để bật notify. Nên bấm **🧪 Test** để kiểm tra kết nối.

---

## 2. Giao diện

### 2.1. Top bar

| Nút | Chức năng |
|-----|-----------|
| **─** | Thu nhỏ cửa sổ |
| **☐ / ❐** | Phóng to / Khôi phục (đổi icon theo trạng thái) |
| **⤓** | Ẩn xuống system tray |
| **✕** | Đóng app |

Cửa sổ tự động **maximized** khi mở.

### 2.2. Khu vực webview

Hiển thị Discord theo grid. Số cột tối đa 4.

### 2.3. Bottom bar

Gồm 3 phần:

#### Global buttons (trái)

| Nút | Chức năng |
|-----|-----------|
| **▶ Start** | Start tất cả profiles |
| **⏹ Stop** | Stop tất cả |
| **🔄 Restart** | Khởi động lại tất cả |
| **🌿 Spawn** | Bật/tắt Spawn toàn bộ |
| **🎣 Fish** | Bật/tắt Fish toàn bộ |
| **⏸ Pause** | Tạm dừng/Tiếp tục toàn bộ auto mode |
| **☕ Break** | Break/Wake toàn bộ |
| **⋮ Sidebar** | Thu gọn/mở sidebar toàn bộ |
| **+ Profile** | Thêm profile mới |
| **⚙ Settings** | Mở cài đặt |

**Trạng thái Spawn/Fish**: Xanh lá = tất cả ON, Xanh dương = một số ON, Đỏ = tất cả OFF.

#### Profile cards (giữa)

Mỗi profile có các nút:

**Hàng 1 - Điều khiển:**
| Nút | Chức năng |
|-----|-----------|
| **▶ Start / ⏹ Stop** | Mở/đóng webview Discord |
| **🔄 Restart** | Khởi động lại profile (đóng webview → tắt auto → mở lại) |
| **🌿 Spawn** | Bật/tắt auto spawn (săn Pokémon) |
| **🎣 Fish** | Bật/tắt auto fish (câu cá) |
| **☕ Break / ☕ Wake** | Nghỉ thủ công / Thoát break sớm |

**Trạng thái nút Spawn/Fish:**
| Màu | Ý nghĩa |
|-----|----------|
| Xanh lá | Đang chạy |
| Xanh dương | Đã tắt |
| Vàng | Profile chưa bật (hasView = false) |

**Hàng 2 - Tiện ích:**
| Nút | Lệnh | Mô tả |
|-----|------|-------|
| **Shop** | `;shop` | Mở shop |
| **✅ Check** | `;checklist` | Xem checklist |
| **🎒 Bag** | `;bag` | Xem túi đồ |
| **Swap** | `;swap` | Đổi Pokémon |
| **📦 Box** | `;box` | Xem box |

**Hàng 3 - Daily - Items:**
| Nút | Lệnh | Mô tả |
|-----|------|-------|
| **📅 Daily** | `;daily` | Nhận daily reward |
| **Grazz** | `;grazz all` | Bón grazz all |
| **Repel** | `;repel all` | Xịt repel all |
| **🥚 Hold** | `;egg hold` | Giữ trứng |
| **🐣 Hatch** | `;egg hatch` | Nở trứng |

**Hàng 4 - Quest:**
| Nút | Lệnh | Mô tả |
|-----|------|-------|
| **🔫 Hunt** | `;hunt` | Hunt Pokémon |
| **Quest** | `;quest` | Xem quest |
| **Q1** | `;quest reset 1` | Reset quest slot 1 |
| **Q2** | `;quest reset 2` | Reset quest slot 2 |
| **Q3** | `;quest reset 3` | Reset quest slot 3 |

**Hàng 5 - Lootbox:**
| Nút | Lệnh | Mô tả |
|-----|------|-------|
| Lootbox icon | `;lootbox all` | Mở tất cả lootbox |
| RB | `;open rb all` | Mở rare box |
| SRB | `;open srb all` | Mở super rare box |
| LB | `;open lb all` | Mở legendary box |
| SB | `;open sb all` | Mở shiny box |

**Hàng 6 - Market & Release:**
- Input text + **🛒 Market**: nhập tên Pokémon → toggle `;market view <tên>` (xanh = đang trong queue)
- **🗑 Release**: toggle `;release duplicate` (xanh = đang trong queue)

**Hàng 7 - Mua ball:**
- Input số lượng + icon ball tương ứng:
  - Pokéball (id 1): `;shop buy 1 <sl>`
  - Greatball (id 2): `;shop buy 2 <sl>`
  - Ultraball (id 3): `;shop buy 3 <sl>`

**Nút trên góc card:**
| Nút | Chức năng |
|-----|-----------|
| **⋮ Sidebar** | Thu gọn/mở sidebar Discord |
| **✏️** | Sửa tên/UID profile |
| **✕** | Xoá profile |

#### Log area (phải)

Hiển thị log realtime. Có ô **Search** để lọc log theo từ khoá.

Định dạng log:
```
[HH:mm:ss] [ProfileName] <tin nhắn>
```

Log màu sắc:
| Màu | Loại |
|-----|------|
| Xanh lá (bold) | Bắt được Pokémon |
| Vàng | Đánh cá / Break |
| Đỏ | Captcha / Ban |

---

## 3. Auto mode: Spawn / Fish

### Spawn
- Gửi lệnh `;p` theo chu kỳ
- Khi phát hiện embed Pokémon → tự động bắt bằng ball phù hợp (dùng `getMaxBallByBorderColor` để chọn ball dựa trên rarity)
- Sau khi bắt xong → kiểm tra egg hatch → lặp lại

### Fish
- Gửi lệnh `;fish` theo chu kỳ
- Khi phát hiện embed Pokémon (cắn câu) → tự động bắt
- Sau khi bắt xong → kiểm tra egg hatch → lặp lại

### Egg Hatch Detection
Cuối mỗi chu kỳ spawn/fish, bot kiểm tra tin nhắn text `"your egg is ready to hatch!"` → tự động gửi `;egg hatch`.

---

## 4. Captcha

### Phát hiện
Bot tự động phát hiện captcha qua embed tin nhắn có chứa chữ "captcha". Khi bị captcha:
- Tắt auto spawn/fish/battle/swap
- Lưu state để sau này restore

### AI Auto-Solve
Nếu bật **AI Auto Solve** trong Settings:
1. Bot tải ảnh captcha từ Discord embed (fallback screenshot)
2. Gửi sang AI Worker (YOLOv8) để dự đoán mã
3. Nếu predict thành công → tự động gõ mã vào Discord
4. Nếu sai → thử lại tối đa `AI Max Attempts` lần
5. Hết lượt thử → gửi ảnh lên Telegram + webhook để giải tay

### Giải tay
1. Gõ mã captcha trực tiếp vào chat Discord (hoặc qua Telegram nếu được gửi ảnh)
2. Bot phát hiện "thank you" / "you can now catch" → tự động restore state

### Sau captcha
- **Đúng**: bot phát hiện tin nhắn xác nhận → bật lại spawn/fish/battle/swap như cũ
- **Sai - ban captcha**: chờ `CAPTCHA_BAN_WAIT_MS` (mặc định 15 phút) → tự resume
- **Captcha embed biến mất > 90s**: auto resume (không cần chờ đủ 15 phút ban)

---

## 5. Settings chi tiết

### Tab "Cơ bản"

**Discord:**
| Setting | Mô tả | Mặc định |
|---------|-------|----------|
| **Webhook URL** | URL webhook Discord để gửi thông báo bắt Pokémon, captcha | (trống) |
| **Discord Notify** | Bật/tắt gửi thông báo lên Discord | ON |

**Telegram:**
| Setting | Mô tả | Mặc định |
|---------|-------|----------|
| **Bot Token** | Token bot Telegram (từ @BotFather) | (trống) |
| **Chat ID** | ID chat/channel Telegram (có thể số âm) | (trống) |
| **Telegram Notify** | Bật/tắt gửi thông báo lên Telegram | ON |

**Cooldown:**
| Setting | Mô tả | Mặc định |
|---------|-------|----------|
| **Spawn (ms)** | Thời gian chờ giữa các lần spawn | 10000 |
| **Fish (ms)** | Thời gian chờ giữa các lần câu | 25000 |

**Lock Screen:**
| Setting | Mô tả | Mặc định |
|---------|-------|----------|
| **Lock Screen Detection** | Tự động tắt spawn/fish khi khoá màn hình, resume khi mở khoá | ON |

**Auto Break:**
| Setting | Mô tả | Mặc định |
|---------|-------|----------|
| **Auto Break** | Tự động nghỉ giải lao ngẫu nhiên | ON |

### Tab "Nâng cao"

**Human Behavior (Giả lập hành vi người):**
| Setting | Mô tả | Mặc định |
|---------|-------|----------|
| **Typo Chance** | Xác suất gõ sai (0-1) để giả lập người dùng | 0.04 (4%) |
| **Skip Cycle Chance** | Xác suất bỏ qua 1 chu kỳ spawn/fish (0-1) | 0.12 (12%) |
| **Natural Pause Chance** | Xác suất tạm dừng tự nhiên giữa các hành động (0-1) | 0.25 (25%) |
| **Pause Min (ms)** | Thời gian tạm dừng tự nhiên tối thiểu | 2000 |
| **Pause Max (ms)** | Thời gian tạm dừng tự nhiên tối đa | 10000 |
| **Type Mean (ms)** | Tốc độ gõ phím trung bình | 350 |
| **Type Std (ms)** | Độ lệch chuẩn tốc độ gõ | 120 |
| **Type Min (ms)** | Tốc độ gõ tối thiểu | 150 |
| **Type Max (ms)** | Tốc độ gõ tối đa | 700 |
| **Move Steps Min** | Số bước di chuyển chuột tối thiểu khi click | 10 |
| **Move Steps Max** | Số bước di chuyển chuột tối đa khi click | 25 |

**Cooldown Variance (Biến động cooldown):**
| Setting | Mô tả | Mặc định |
|---------|-------|----------|
| **Min** | Hệ số biến động cooldown tối thiểu (0.5 = cooldown ngắn hơn 50%) | 0.5 |
| **Max** | Hệ số biến động cooldown tối đa (2.5 = cooldown dài hơn 150%) | 2.5 |

**Break Settings:**
| Setting | Mô tả | Mặc định |
|---------|-------|----------|
| **Session Break Min (ms)** | Thời gian chạy tối thiểu trước khi nghỉ | 600000 (10 phút) |
| **Session Break Max (ms)** | Thời gian chạy tối đa trước khi nghỉ | 1800000 (30 phút) |
| **Duration Min (ms)** | Thời gian nghỉ tối thiểu | 120000 (2 phút) |
| **Duration Max (ms)** | Thời gian nghỉ tối đa | 600000 (10 phút) |

**Captcha:**
| Setting | Mô tả | Mặc định |
|---------|-------|----------|
| **AI Auto Solve** | Bật/tắt tự động giải captcha bằng AI | ON |
| **AI Max Attempts** | Số lần AI được phép thử trước khi chuyển manual | 2 |
| **Auto Captcha (ms)** | Delay sau AI predict trước khi gõ (nhân Cooldown Variance) | 5000 |
| **Ban Wait (ms)** | Thời gian chờ khi bị ban captcha trước khi tự động resume | 900000 (15 phút) |
| **Stale Skip (ms)** | Bỏ qua captcha cũ ngay sau khi hết ban | 10000 (10 giây) |

---

## 6. Command Queue

Khi bấm các nút lệnh (Quest, Shop, Daily, Hunt, Bag, Box, Check, Swap, Release, Grazz, Repel, Egg Hold, Egg Hatch, Market, Lootbox, RB, SRB, LB, SB):
- **Lần 1**: thêm vào queue (nút chuyển xanh lá)
- **Lần 2**: xoá khỏi queue (nút về xanh dương)

Khi đang trong spawn/fish loop, bot sẽ xử lý từng lệnh trong queue trước khi tiếp tục auto action.


---

## 7. Thông báo

### Discord Webhook
- Khi bắt được Pokémon: gửi embed với thông tin Pokémon (tên, rarity, IV, stats...)
- Khi AI hết lượt thử captcha: gửi thông báo kèm ảnh captcha
- Sự kiện khác: ban, break...

### Telegram
- Khi bắt được Pokémon: gửi ảnh GIF Pokémon + thông tin
- Khi AI hết lượt thử captcha: gửi ảnh captcha để giải tay

---

## 8. Xử lý sự cố

### App không mở được
- Cài [Microsoft Visual C++ Redistributable](https://aka.ms/vs/17/release/vc_redist.x64.exe)
- Chạy với quyền Administrator
- Kiểm tra file `profiles.json` có đúng định dạng JSON không

### Bot không bắt Pokémon
- Kiểm tra webview đã đăng nhập Discord chưa
- Kiểm tra đang ở đúng kênh chat
- Kiểm tra cooldown có quá ngắn không (recommend: spawn ≥ 8000, fish ≥ 20000)
- Xem log để biết lỗi chi tiết

### Captcha không tự giải
- Kiểm tra AI Worker đã được khởi động chưa (log `[AI-WORKER]` khi start)
- Kiểm tra `AUTO_CAPTCHA` có bật trong Settings không
- Nếu AI timeout (quá 30s), kiểm tra Python model có chạy được không
- Nếu AI hết lượt thử, captcha sẽ được gửi lên Telegram → giải tay

### Spawn/Fish loop bị treo
- Kiểm tra webview còn hoạt động không
- Bấm **Restart** để khởi động lại profile
- Kiểm tra log có lỗi "captcha" hoặc "ban" không

### Egg không tự hatch
- Bot chỉ kiểm tra egg hatch sau mỗi chu kỳ spawn/fish
- Nếu không có spawn/fish, egg sẽ không được kiểm tra
- Có thể bấm **🐣 Hatch** thủ công

### Log không hiển thị
- Kéo xuống cuối log (auto scroll)
- Dùng ô Search để tìm log theo profile name hoặc từ khoá
