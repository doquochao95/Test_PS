# Test Gift Bot

Bot Discord để test chức năng auto-claim gift.

## Cài đặt

1. Set token và channel ID:
   - Windows CMD: `set BOT_TOKEN=token_cua_bot` và `set CHANNEL_ID=id_kênh`
   - Hoặc sửa trực tiếp trong `index.js`

2. Chạy:
```bash
node index.js
```

## Lệnh

| Lệnh | Mô tả |
|------|-------|
| `!testgift` | Gửi 1 gift random vào kênh hiện tại |
| `!testgift <tên>` | Gửi gift với tên tùy chỉnh |
| `!autogift <giây>` | Tự động spam gift mỗi X giây vào kênh đã cấu hình |
| `!stop` | Dừng spam |

## Cấu trúc embed

- Title: `💥 RƠI TRANG BỊ!`
- Description: tên item + type + `AI NHANH TAY LỤM NÀO!`
- Field: chỉ số
- Button: `🤲 LỤM ĐỒ!` với customId `gift_<timestamp>`

Bot sẽ tự động disable button và ghi "LỤM BỞI <user>" khi có người click.