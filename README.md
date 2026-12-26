# TrộnĐề.vn

Web tạo và trộn đề trắc nghiệm cho giáo viên. Giao diện có 3 bước ở `/exams/new`: tải đề, duyệt câu hỏi, trộn và in.

## Chạy trên máy

Cần Node.js 22 trở lên.

```bash
npm install
npm run dev
```

Mở http://localhost:3000. Không cần file `.env`: phần đăng nhập và lưu đề dùng luôn dự án Supabase của trang.

## Kiểm tra

```bash
npm run typecheck
npm test
npm run build
```

## Cách hoạt động

- File được đọc ngay trong trình duyệt ([docs/parser.md](docs/parser.md)), rồi trộn bằng thuật toán có seed ([docs/shuffle.md](docs/shuffle.md)).
- Có thể rút ngẫu nhiên một số câu theo chương và mức độ từ ngân hàng trước khi trộn ([docs/pick.md](docs/pick.md)).
- Đề đang làm được lưu ở `localStorage`, mỗi trình duyệt một đề. Hình trong đề nằm ở IndexedDB.
- Bấm "Lưu đề" thì đề được cất vào tài khoản trên Supabase, mở lại được trên máy khác ([docs/accounts.md](docs/accounts.md)).
- Bộ mã đề giữ bản chụp câu hỏi lúc trộn. Sửa câu sau đó không làm bảng đáp án lệch với đề đã in, muốn dùng câu mới thì trộn lại.
- PDF được tạo bằng hộp thoại in của trình duyệt. Mỗi mã đề có số trang riêng ở chân trang.
