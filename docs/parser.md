# Đọc đề dán

Code nằm ở `src/lib/parser`. Không dùng AI, không đọc database và chạy được ở cả server lẫn trình duyệt.

`parseExam(text)` trả về:

- `exam`: đề theo JSON chuẩn (`exam_meta`, `questions`), giống output của bộ đọc bằng AI sau này. Tên đề, môn và thời gian là `null` khi không tìm thấy.
- `unassigned`: phần chữ không thuộc câu nào (tiêu đề, lời dẫn, đoạn văn dùng chung), kèm số dòng.

Hàm không ném lỗi. Chỗ nào không chắc thì ghi vào `question.warning` và `exam_meta.detected_warnings`.

## Mẫu

```
Câu 1: She ___ to school every day.
A. go
*B. goes
C. going
D. gone
Lời giải: Chủ ngữ số ít nên dùng "goes".
```

- **Số câu:** `Câu 1:`, `Câu 1.`, `1.`, `1)`, `Question 1:`. Có thể kèm `(NB)`, `[VDC]`, `(0,25 điểm)`.
- **Đáp án:** `A.`, `A)`, `A:`, chữ cái viết hoa, mỗi đáp án một dòng hoặc nhiều đáp án trên một dòng.
- **Đáp án đúng:** `*` trước chữ cái, dòng `Đáp án: B`, hoặc bảng `1.B 2.A 3.D`.
- **Lời giải:** `Lời giải:` hoặc `Giải thích:`.

## Đề không có đáp án

Vẫn đọc đủ câu, mỗi câu thiếu có cảnh báo và không có đáp án nào `is_correct`. Phải bổ sung trước khi trộn: chọn từng câu, hoặc dán thêm bảng `1.B 2.A 3.D` vào cuối đề rồi đọc lại.

Khi các nguồn mâu thuẫn (dấu `*` ở A nhưng ghi `Đáp án: B`), câu cũng để trống đáp án đúng và có cảnh báo.

## Giới hạn

- Chỉ đọc chữ. Chưa đọc file `.docx`, ảnh hay PDF scan, và không thấy gạch chân hoặc tô đậm.
- Chỉ đọc câu một lựa chọn. Câu đúng/sai và tự luận có cảnh báo.
- Đoạn văn dùng chung nằm trong `unassigned`, chưa tự gắn vào nhóm câu.
- Bảng đáp án dạng lưới (một hàng số câu, một hàng chữ cái) chưa đọc được.
