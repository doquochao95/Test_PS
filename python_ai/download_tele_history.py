import os
import asyncio
from telethon import TelegramClient
from dotenv import load_dotenv

# ==========================================
# CẤU HÌNH API
# Lấy API_ID và API_HASH từ https://my.telegram.org/apps
# ==========================================
API_ID = 35440941 # ĐỔI SỐ NÀY THÀNH API ID CỦA BẠN
API_HASH = '9d41e961e57510228d9a62f79878e6c5' # ĐỔI CHUỖI NÀY THÀNH API HASH CỦA BẠN
# ==========================================

# Tên session (sẽ tạo ra file session_name.session để lần sau không cần đăng nhập lại)
SESSION_NAME = 'my_tele_session'

# Thư mục lưu ảnh
SAVE_DIR = os.path.join("dataset", "images")
os.makedirs(SAVE_DIR, exist_ok=True)

async def download_history(target_chat_name):
    # Khởi tạo client
    client = TelegramClient(SESSION_NAME, API_ID, API_HASH)
    
    print("Đang khởi động Telegram Client...")
    await client.start()
    print("Đăng nhập thành công!")

    # Tìm chat/channel/group theo tên hoặc ID
    try:
        # Xử lý nếu user nhập Chat ID dạng số (ID có thể chứa dấu trừ ở đầu)
        try:
            target = int(target_chat_name)
        except ValueError:
            target = target_chat_name
            
        entity = await client.get_entity(target)
        print(f"Đã tìm thấy Chat: {entity.title if hasattr(entity, 'title') else entity.username}")
    except ValueError:
        print(f"Lỗi: Không tìm thấy chat '{target_chat_name}'. Bạn thử nhập Username hoặc kiểm tra lại tên.")
        return

    # Quét tin nhắn
    print(f"Bắt đầu tải ảnh từ {target_chat_name} vào thư mục {SAVE_DIR}...")
    count = 0
    
    # Lấy toàn bộ tin nhắn (có thể tốn thời gian nếu chat có hàng ngàn tin)
    total_scanned = 0
    async for message in client.iter_messages(entity):
        total_scanned += 1
        
        # In tiến độ cho mỗi 100 tin nhắn để biết script không bị đơ
        if total_scanned % 100 == 0:
            print(f"... Đã quét qua {total_scanned} tin nhắn ...")
            
        is_photo = message.photo
        is_image_doc = (message.document and message.document.mime_type and message.document.mime_type.startswith('image/'))
        
        if is_photo or is_image_doc:
            # Bạn có thể lưu file theo ID tin nhắn để không bị trùng
            ext = ".png" if is_image_doc else ".jpg"
            file_name = f"history_{message.id}{ext}"
            file_path = os.path.join(SAVE_DIR, file_name)
            
            # Tải ảnh xuống
            await client.download_media(message, file_path)
            count += 1
            print(f"[{count}] Đã tải: {file_name}")

    print(f"🎉 Hoàn tất! Đã quét qua {total_scanned} tin nhắn. Tải xuống tổng cộng {count} ảnh.")
    await client.disconnect()

if __name__ == '__main__':
    print("========================================")
    print(" CÔNG CỤ TẢI ẢNH LỊCH SỬ TELEGRAM ")
    print("========================================")
    
    # Kiểm tra cấu hình
    if API_ID == 1234567 or API_HASH == 'your_api_hash_here':
        print("❌ LỖI: Bạn chưa cấu hình API_ID và API_HASH!")
        print("Hãy đăng nhập vào https://my.telegram.org/apps để lấy thông tin")
        print("Sau đó sửa file tải này và điền thông tin vào dòng 7 và 8.")
        exit(1)
        
    chat_input = input("Nhập tên channel, username, hoặc Chat ID Telegram cần tải ảnh: ")
    
    if chat_input.strip():
        # Chạy bất đồng bộ
        asyncio.run(download_history(chat_input.strip()))
    else:
        print("Bạn chưa nhập mục tiêu. Đã hủy!")
