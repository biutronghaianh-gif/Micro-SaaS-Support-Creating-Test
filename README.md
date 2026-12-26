# TrộnĐề.vn

Web tạo và trộn đề trắc nghiệm cho giáo viên. Giao diện có 3 bước ở `/exams/new`: tải đề, duyệt câu hỏi, trộn và in.

## Chạy trên máy

Cần Node.js 22 trở lên.

```bash
npm install
npm run dev
```

Mở http://localhost:3000. Màn hình tạo đề chưa cần database hay file `.env`.

## Kiểm tra

```bash
npm run typecheck
npm test
npm run build
```

## Cách hoạt động

- File được đọc ngay trong trình duyệt ([docs/parser.md](docs/parser.md)), rồi trộn bằng thuật toán có seed ([docs/shuffle.md](docs/shuffle.md)).
- Có thể rút ngẫu nhiên một số câu theo chương và mức độ từ ngân hàng trước khi trộn ([docs/pick.md](docs/pick.md)).
- Đề đang làm được lưu ở `localStorage`, mỗi trình duyệt một đề. Chưa có đăng nhập và chưa lưu vào [database](docs/database.md).
- Bộ mã đề giữ bản chụp câu hỏi lúc trộn. Sửa câu sau đó không làm bảng đáp án lệch với đề đã in, muốn dùng câu mới thì trộn lại.
- PDF được tạo bằng hộp thoại in của trình duyệt. Mỗi mã đề có số trang riêng ở chân trang.
