# Rút câu từ ngân hàng

Code nằm ở `src/lib/pick`. Không dùng AI, không cần đăng nhập và chạy ngay trong trình duyệt.

Giáo viên nhập số câu cho từng ô của bảng chương × mức độ (`plan`). `pickQuestions(questions, plan, seed)` trả về id các câu được rút, theo thứ tự trong ngân hàng. Kết quả lưu ở `ExamDraft.pick`; `ExamDraft.questions` vẫn giữ cả ngân hàng, và `toSnapshot` chỉ lấy các câu đã rút để trộn. Mọi mã đề dùng chung các câu này.

## Các bước

1. Bỏ các câu chưa trộn được (thiếu đáp án đúng, thiếu nội dung).
2. Trộn thứ tự cả ngân hàng bằng `seed` rồi lấy lần lượt, câu nào có ô đã đủ thì bỏ qua. Trong một ô, các câu đứng riêng có cơ hội được rút như nhau.
3. Câu chung đoạn văn được rút cả nhóm, để bài điền từ không thiếu chỗ trống. Nếu không vừa số câu thì trộn lại, tối đa 500 lần, rồi báo lỗi.

Nhập tổng số câu của một mức độ thì `spread` chia đều cho các chương, chương thiếu câu thì dồn sang chương khác.

Chỉ nhập tổng số câu của đề (ô "Số câu mỗi đề" ở bước 3, hoặc ô tổng trong bảng) thì `planFor` lập bảng: giữ tỉ lệ mức độ và các chương của bảng đang có, chưa có bảng thì theo tỉ lệ của ngân hàng. Đề không ghi chương hay mức độ vẫn dùng được. Nhập đủ cả ngân hàng thì bỏ phần rút câu.

## Rút lại đúng đề cũ

Cần cùng ngân hàng, cùng bảng số câu và cùng seed. Thêm, xóa, đổi chương hay mức độ của câu trong ngân hàng thì cùng seed có thể ra câu khác. Các câu đã rút được lưu theo id nên đề đang làm không bị đổi.

Nếu sửa thuật toán làm cùng một seed ra câu khác, phải tăng `PICK_VERSION`.
