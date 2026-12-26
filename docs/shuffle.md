# Thuật toán trộn đề

Code nằm ở `src/lib/shuffle`. Không dùng AI, không đọc database và chạy được ở cả server lẫn trình duyệt.

## Cách dùng

- `createVariants(snapshot, settings, codes, batchSeed)` tạo cả đợt mã đề. `batchSeed` nên là chuỗi ngẫu nhiên, ví dụ `crypto.randomUUID()`.
- `shuffleExam(snapshot, settings, seed)` tạo lại đúng một mã đề từ `seed` đã lưu.

Lưu `snapshot`, `settings` và `ALGO_VERSION` vào `shuffle_batches`; lưu `code`, `seed`, `layout`, `answerKey` vào `exam_variants`.

## Các bước

1. Kiểm tra đề: mỗi câu có đúng một đáp án đúng, vị trí đáp án liên tục.
2. Gom câu chung đoạn văn thành một khối.
3. Từ `seed`, trộn thứ tự khối, rồi trộn câu trong khối nếu nhóm cho phép (Fisher–Yates).
4. Đảo đáp án của từng câu, giữ yên đáp án cố định.
5. Tính bảng đáp án từ vị trí mới của đáp án đúng.
6. Làm lại 20 lần cho mỗi mã đề và giữ bản ít trùng đáp án nhất với các mã trước.

## Đáp án cố định

- Đáp án `is_fixed` đứng yên, đáp án khác không nhảy qua nó.
- Đáp án nhắc chữ cái ("Cả A và B đều đúng") thì chính nó và các đáp án được nhắc đều đứng yên, kể cả khi quên gắn cờ.

## Giới hạn

- Chỉ trộn câu một lựa chọn (`single_choice`).
- Không sửa chữ trong đề. Lời giải viết "chọn B", nội dung câu viết "xem câu 3", hoặc đoạn văn điền từ có đánh số chỗ trống sẽ lệch sau khi trộn. Với những câu này hãy tắt trộn, hoặc viết lời giải không nhắc chữ cái.

## Đổi thuật toán

Nếu cùng một seed cho ra kết quả khác trước, phải tăng `ALGO_VERSION`. Mã đề cũ vẫn in lại được từ `layout` đã lưu.
