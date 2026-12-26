# Đọc đề dán

Code nằm ở `src/lib/parser`. Không dùng AI, không đọc database và chạy được ở cả server lẫn trình duyệt.

```ts
const exam = readDocx(bytes); // hoặc await readPdf(bytes)
const key = await readPdf(keyBytes); // file đáp án riêng, nếu có
parseExam(exam.text, { answers: key.text, warnings: [...exam.warnings, ...key.warnings] });
```

Với đề dán thì gọi thẳng `parseExam(text)`. Kết quả gồm:

- `exam`: đề theo JSON chuẩn (`exam_meta`, `questions`), giống output của bộ đọc bằng AI sau này. Tên đề, môn và thời gian là `null` khi không tìm thấy.
- `chapters`: chương của từng câu, theo thứ tự trong `exam.questions`, `null` khi không rõ. Để riêng vì JSON chuẩn không có trường này.
- `passages`: lời dẫn và đoạn văn dùng chung, kèm các câu dùng nó.
- `unassigned`: phần chữ còn lại không thuộc câu nào (tên trường, đề mục), kèm số dòng. Dòng đã đọc thành tên đề, môn, thời gian và ô họ tên không nằm ở đây.

`parseExam` không ném lỗi. `readDocx` và `readPdf` ném `DocxError`, `PdfError` với thông báo tiếng Việt khi không mở được file. Chỗ nào không chắc thì ghi vào `question.warning` và `exam_meta.detected_warnings`.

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

## File Word và PDF

- Đáp án **tô màu** (vàng hoặc màu khác) được tính là đáp án đúng khi chữ cái, hoặc ít nhất nửa nội dung, có tô. Tô một từ khóa thì không tính.
- Word: đọc được `Câu 1:`, `A.` do Word đánh số tự động, đáp án nằm trong bảng, và cách tô màu của Google Docs.
- PDF: đọc được đề hai cột, phần tô màu xuất từ Word và phần tô bằng công cụ highlight của trình đọc PDF.
- Khi chạy `readPdf` trong trình duyệt phải đặt `GlobalWorkerOptions.workerSrc` của `pdfjs-dist` trước. Ở server thì không cần.

## Gạch chân, số mũ, chỉ số dưới (chỉ file Word)

Được ghi ngay trong nội dung: `pl[u]ay[/u]ed`, `2[sup]10[/sup]`, `H[sub]2[/sub]O`. Giáo viên có thể gõ các thẻ này khi sửa câu. Code đọc thẻ nằm ở `src/lib/rich-text.ts`.

- Gạch chân cả một đáp án thì bỏ, vì đó thường là cách đánh dấu đáp án đúng và in ra sẽ lộ đáp án.
- Khoảng trắng dài có gạch chân được đổi thành `______`.

## Hình và công thức (chỉ file Word)

- **Công thức** thành LaTeX trong `[math]...[/math]`, hiển thị bằng KaTeX. Đọc được Equation của Word (`omml.ts`), MathType và Equation 3.0 (`mathtype.ts`). LaTeX không chứa khoảng trắng để không bị nhầm với chỗ tách đáp án.
- **Hình** thành `[hình:id:rộngxcao]`, kích thước tính bằng px. Sửa hai số này để đổi cỡ hình khi in. Nhận PNG, JPEG, GIF, BMP, WebP, kể cả hình đã cắt, xoay hoặc lật trong Word.
- `readDocx` trả dữ liệu hình trong `images`. `readFile` cắt, thu nhỏ rồi cất vào IndexedDB (`src/lib/exam/images.ts`). Id là mã băm của hình nên cùng một hình chỉ lưu một lần.
- Khi mở trang, hình cũ hơn một ngày mà không khóa `localStorage` nào còn nhắc tới sẽ bị xóa.
- Hình đặt tự do ở dòng đáp án A, và hình nằm dưới đáp án cuối, được đưa lên nội dung câu. Trường hợp sau có cảnh báo để giáo viên kiểm tra.
- Công thức có phần chưa hiểu thì ghi `[công thức]` kèm cảnh báo, không đoán.

## Đoạn dùng chung

Phần chữ giữa hai câu được coi là đoạn dùng chung khi có dòng mở đầu bằng "Read the...", "Mark the letter...", "Đọc đoạn..." hoặc có ghi khoảng câu ("questions 3 to 5", "từ câu 3 đến câu 5").

- Có ghi khoảng câu thì gắn đúng các câu đó.
- Không ghi thì gắn tới trước phần chữ kế tiếp, kèm cảnh báo để giáo viên kiểm tra.
- Khi in, số câu trong khoảng và số ở chỗ trống `(3) ____` được đổi theo thứ tự của từng mã đề. Code nằm ở `src/lib/passage.ts`.

## Ngân hàng câu hỏi dạng bảng (chỉ file Word)

Bảng có hàng tiêu đề, mỗi hàng một câu. Thứ tự cột tùy ý:

| Cột | Tên cột nhận được |
| --- | --- |
| Số câu | `STT`, `TT`, `Câu` |
| Nội dung (bắt buộc) | `Nội dung`, `Câu hỏi`; có thể chứa luôn các dòng `A.` đến `D.` |
| Từng đáp án | `A`, `B`, `C`, `D`, hoặc `Đáp án A`, `Phương án A` |
| Đáp án đúng | `Đáp án`, `Đáp án đúng` |
| Mức độ | `Loại câu`, `Mức độ`, `Độ khó`: Dễ = `nhan_biet`, TB = `thong_hieu`, Khó = `van_dung`, Rất khó = `van_dung_cao` |
| Cố định | chữ cái (`D`) thì giữ yên đáp án đó, `x` hoặc `có` thì không đảo đáp án của câu |
| Chương | `Chương`, `Tên chương`, `Chủ đề`; ghi số hoặc tên |
| Mã câu | `Mã`, `Mã câu`: `C2-1-003` là câu của chương 2, dùng khi không có cột chương |
| Lời giải | `Lời giải`, `Giải thích` |

Cột khác được bỏ qua. Khi gõ tay cũng dùng được dòng `Cố định: D`.

## Chương

Lấy theo thứ tự ưu tiên:

1. Dòng `Chương: 2` hoặc `Chương: Hàm số` trong câu, cột chương hoặc mã câu trong bảng.
2. Đề mục `Chương 2: Phần cứng` (cả `Chủ đề`, `Chuyên đề`) đứng trước câu, kể cả hàng gộp ô trong bảng. Áp dụng tới đề mục kế tiếp. Nhiều đề mục liền nhau ở đầu đề được coi là mục lục.

Tên chương chỉ cần ghi một lần, ở đề mục hoặc ở chú thích đầu đề dạng `C1: Tổng quan; C2: Phần cứng`.

## File đáp án riêng

Ghép theo số câu. Nhận các dạng:

- `1.B 2.A 3.D`, `1-B`, `Câu 1: B`, kể cả mỗi câu một dòng
- bảng lưới (một hàng số câu, một hàng chữ cái) hoặc bảng nhiều cột `Câu | Đáp án`
- lời giải từng câu có `Đáp án: B` hoặc `Chọn B`; lời giải được đưa vào câu nếu đề chưa có
- chính đề đó, nhưng đã đánh dấu đáp án

File có nhiều cột cho nhiều mã đề thì không ghép và có cảnh báo.

## Đề không có đáp án

Vẫn đọc đủ câu, mỗi câu thiếu có cảnh báo và không có đáp án nào `is_correct`. Phải bổ sung trước khi trộn: chọn từng câu, đưa thêm file đáp án, hoặc dán thêm bảng `1.B 2.A 3.D` vào cuối đề rồi đọc lại.

Khi các nguồn mâu thuẫn (dấu `*` ở A nhưng ghi `Đáp án: B`), câu cũng để trống đáp án đúng và có cảnh báo.

## Giới hạn

- Chưa đọc PDF scan, file `.doc` cũ. Hình và công thức trong PDF bị mất.
- Trong Word, hình ghép từ Shape, biểu đồ và hình WMF/EMF chưa đọc được, được ghi là `[hình]` kèm cảnh báo.
- Chưa nhận đáp án đánh dấu bằng gạch chân, tô đậm hay chữ màu.
- Tô màu chỉ nhận được từ file. Chữ dán vào ô nhập không còn màu.
- Ngân hàng dạng bảng xuất ra PDF chưa đọc được, và sẽ báo không tìm thấy câu hỏi.
- PDF có phông chữ lỗi có thể ra sai dấu tiếng Việt. Nếu có bản Word thì nên dùng bản Word.
- Chỉ đọc câu một lựa chọn. Câu đúng/sai và tự luận có cảnh báo.
- Gạch chân, số mũ, chỉ số dưới chỉ đọc được từ file Word. PDF và chữ dán bị mất các phần này mà không có cảnh báo.
