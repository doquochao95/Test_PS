# PokéMeow Auto Bot

Auto spawn và catch Pokémon trong PokéMeow Discord bot bằng Playwright.

## Yêu cầu

- Node.js 18+
- Chrome browser
- Playwright

## Cài đặt

```bash
npm install
npx playwright install chromium
```

## Sử dụng

```bash
npm start
```

Lần đầu chạy sẽ mở Chrome, đăng nhập Discord thủ công. Dữ liệu session được lưu trong `pokemeow_user_data/` để lần sau tự động đăng nhập.

## Lệnh điều khiển

| Lệnh | Chức năng |
|------|-----------|
| `s` | Bật/tắt auto spawn (`;p`) |
| `c` | Bật/tắt auto catch |
| `f` | Bật/tắt auto fish (`;f`) |
| `i` | Xem trạng thái + thống kê |
| `e` | Thoát |

## Spawn (`;p`)

1. Gửi lệnh `;p` để spawn Pokémon
2. Dùng `[role="article"]` để lấy message cuối
3. Tìm embed trong message, lấy tên Pokémon từ `<strong>` cuối trong description
4. Lấy độ hiếm từ footer
5. Chọn ball theo độ hiếm và click

### Ball theo độ hiếm

| Độ hiếm | Ball tối đa | Thử lần lượt |
|---------|-------------|-------------|
| common / uncommon | pokeball | pokeball |
| rare | greatball | greatball → pokeball |
| super rare | ultraball | ultraball → greatball → pokeball |
| ultra rare / legendary | masterball | masterball → premierball → ultraball → greatball → pokeball |

## Fishing (`;f`)

1. Gửi lệnh `;f` để câu cá
2. Chờ embed phản hồi từ PokéMeow
3. Nếu có nút cần câu → tự động click (cá cắn câu)
4. Chờ Pokémon xuất hiện → bắt bằng **pokeball** (mặc định)
5. Nếu không có nút cần câu → không có cá cắn câu

### Luân phiên Spawn & Fish

Khi cả `spawn` và `fish` đều bật, tool tự động luân phiên giữa `;p` và `;f` sau mỗi chu kỳ.

## Captcha

Khi gặp captcha, tất cả auto mode tự tắt. Sau khi nhập captcha thủ công và có tin nhắn "Thank you, you may continue playing!", bot tự động bật lại spawn, catch.

## Cấu trúc project

```
├── index.js              # Orchestrator chính
├── config.js             # Hằng số, cấu hình, helpers
├── stats.js              # Thống kê bắt Pokémon
├── human-behavior.js     # Hành vi giống người + log file
├── page-helper.js        # DOM operations cho Discord
├── notifier.js           # Popup Windows + webhook Discord
├── pokemeow_user_data/   # Session Chrome (tự động tạo)
└── pokemeow_stats.json   # Thống kê persisted (tự động tạo)
```

## Tính năng nâng cao

- **Log file**: Mọi hoạt động được ghi vào `pokemeow.log`
- **Thống kê**: Catch rate, số lượng theo rarity, lưu giữa các session
- **Webhook**: Đặt biến môi trường `POKEMEOW_WEBHOOK` để nhận thông báo khi có rare/captcha
- **Chống phát hiện**: Delay gõ phím theo phân phối Gaussian, di chuột jitter, scroll ngẫu nhiên
- **Graceful shutdown**: Ctrl+C để lưu stats trước khi thoát

## Webhook

```bash
# Windows PowerShell
$env:POKEMEOW_WEBHOOK="https://discord.com/api/webhooks/..."
npm start
```
