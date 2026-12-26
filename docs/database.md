# Database

Schema nằm ở `src/db/schema`, migration ở `src/db/migrations`. Database dùng Supabase (PostgreSQL 15 trở lên).

## Tạo bảng trên Supabase

1. Chép `.env.example` thành `.env` và điền `DATABASE_URL`.
2. Chạy `npm install`.
3. Chạy `npm run db:migrate`.

## Đổi schema

1. Sửa file trong `src/db/schema`.
2. Chạy `npm run db:generate` để tạo migration mới. Không sửa migration đã chạy.
3. Chạy `npm test`. Test áp mọi migration lên một PostgreSQL chạy trong bộ nhớ, không cần Supabase.

## Cần nhớ

- Migration `0001` chứa trigger và các ràng buộc Drizzle không khai báo được. Chúng không xuất hiện trong file TypeScript.
- Không cập nhật `credit_accounts.balance` trực tiếp. Thêm dòng vào `credit_ledger`, trigger sẽ cập nhật số dư.
- Trình duyệt lưu và mở đề bằng hai hàm `save_exam` và `load_exam` (migration `0003`), chạy với quyền của người dùng nên RLS vẫn áp dụng. Thêm trường vào `ExamDraft` thì phải thêm cột và sửa cả hai hàm, nếu không trường đó sẽ mất khi lưu. Test "mở lại đúng y đề" kiểm tra việc này.
- Bảng mới không tự mở cho trình duyệt. Bảng nào cần đọc từ trình duyệt thì migration phải có `GRANT` cho `authenticated` và policy RLS.
- Kết nối `src/db/index.ts` bỏ qua RLS, nên truy vấn ở server phải tự lọc theo người dùng.
- Database không kiểm tra câu một lựa chọn có đúng một đáp án đúng. Code phải kiểm tra trước khi trộn.
