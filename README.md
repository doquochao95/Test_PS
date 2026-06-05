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
node debug_pokemeow_auto.js
```

Lần đầu chạy sẽ mở Chrome, đăng nhập Discord thủ công. Dữ liệu session được lưu trong `pokemeow_user_data/` để lần sau tự động đăng nhập.

## Lệnh điều khiển

| Lệnh | Chức năng |
|------|-----------|
| `spawn` | Bật/tắt auto spawn |
| `catch` | Bật/tắt auto catch |
| `status` | Xem trạng thái |
| `exit` | Thoát |

## Cách hoạt động

1. Gửi lệnh `;p` để spawn Pokémon
2. Dùng `[role="article"]` để lấy message cuối
3. Tìm embed trong message, lấy tên Pokémon từ `<strong>` cuối trong description
4. Lấy độ hiếm từ footer
5. Chọn ball theo độ hiếm và click

## Ball theo độ hiếm

| Độ hiếm | Ball tối đa | Thử lần lượt |
|---------|-------------|-------------|
| common / uncommon | pokeball | pokeball |
| rare | greatball | greatball → pokeball |
| super rare | ultraball | ultraball → greatball → pokeball |
| ultra rare / legendary | masterball | masterball → premierball → ultraball → greatball → pokeball |

## Captcha

Khi gặp captcha, auto spawn và catch tự tắt. Sau khi nhập captcha thủ công và có tin nhắn "Thank you, you may continue playing!", bot tự động bật lại.
