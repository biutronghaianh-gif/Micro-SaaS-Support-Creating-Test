# Tài khoản và lưu đề

Trộn đề không cần đăng nhập. Phải đăng nhập khi:

- lưu đề vào tài khoản và mở lại đề đã lưu,
- đọc file trên 50MB (tối đa 200MB, giới hạn ở `src/lib/exam/read-file.ts`),
- đăng ký dùng AI (tính năng AI chưa mở).

File luôn được đọc trong trình duyệt, không gửi lên máy chủ. Mốc 50MB vì vậy là quy định của trang, không phải lớp bảo mật.

## Cài đặt trên Supabase

Các mục này nằm trong Dashboard, không nằm trong code. Hộp đăng nhập chỉ hiện những cách đang bật.

1. **Authentication → URL Configuration:** Site URL là địa chỉ của trang. Redirect URLs thêm `https://<tên miền>/exams/new`, và `http://localhost:3000/exams/new` khi chạy trên máy.
2. **Google:** tạo OAuth client loại "Web application" trong Google Cloud, thêm redirect URI `https://<mã dự án>.supabase.co/auth/v1/callback`, rồi điền Client ID và Client Secret vào Authentication → Providers → Google.
3. **Email:** Supabase chỉ gửi thử cho thành viên dự án, 2 email mỗi giờ. Muốn giáo viên nhận được email thì điền SMTP riêng ở Authentication → SMTP Settings. Muốn email có mã để nhập tay thì thêm `{{ .Token }}` vào mẫu "Magic Link" và "Confirm signup". Chưa làm phần này thì nên tắt đăng nhập bằng email.

Địa chỉ dự án và publishable key trong `src/lib/auth/client.ts` được phép công khai. Không đưa secret key hay mật khẩu database vào repo. Muốn dùng dự án khác thì đặt `NEXT_PUBLIC_SUPABASE_URL` và `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.

## Cách lưu

- Đề chỉ được gửi lên khi bấm "Lưu đề". Bản đang làm vẫn tự lưu trong trình duyệt.
- Mỗi lần lưu gửi kèm mốc thời gian của lần trước. Nếu đề đã bị sửa ở máy khác thì không ghi đè mà cho lưu thành đề mới.
- Bộ mã đề đã lưu không bị sửa. Trộn lại rồi lưu thì thêm bộ mới, và khi mở lại sẽ thấy bộ mới nhất.
- Hình nằm ở bucket `exam-images`, đường dẫn `<id người dùng>/<mã băm>`. Hình không bị xóa theo đề, vì nhiều đề có thể dùng chung.
