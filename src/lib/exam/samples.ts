// Đề mẫu viết theo mẫu dán, để đi qua đúng bộ đọc đề như đề của giáo viên.
export const SAMPLES = [
  {
    id: "english",
    label: "Tiếng Anh THPT (6 câu)",
    text: `Đề kiểm tra Tiếng Anh THPT — Học kỳ 1
Thời gian: 45 phút
Câu 1: She _______ to London three times since 2022.
*A. has been
B. went
C. was going
D. goes
Câu 2: Choose the word whose "-ed" ending is pronounced differently from the others.
A. played
B. cleaned
*C. watched
D. opened
Câu 3: Which of the following is a synonym for "crucial"?
A. Essential
B. Vital
C. Important
*D. All of the above
Câu 4: If I had studied harder for the midterm, I _______ the scholarship.
A. will get
*B. would have gotten
C. got
D. would get
Câu 5: The book _______ you lent me yesterday is fascinating.
A. who
B. whom
C. which
D. whose
Câu 6: By the time we arrived at the station, the train _______.
A. leaves
B. has left
*C. had already left
D. is leaving`,
  },
  {
    id: "informatics",
    label: "Tin học đại cương (5 câu)",
    text: `Đề ôn tập Tin học đại cương — Cấu trúc dữ liệu
Thời gian: 15 phút
Câu 1: Cấu trúc dữ liệu ngăn xếp (Stack) hoạt động theo nguyên tắc nào?
A. FIFO (Vào trước ra trước)
*B. LIFO (Vào sau ra trước)
C. Truy cập ngẫu nhiên
D. Ưu tiên theo khóa
Câu 2: Độ phức tạp thời gian trung bình của thuật toán Tìm kiếm nhị phân (Binary Search) là:
A. O(1)
*B. O(log n)
C. O(n)
D. O(n log n)
Câu 3: Trong mô hình quan hệ cơ sở dữ liệu, khóa chính (Primary Key) cần thỏa mãn:
A. Giá trị là duy nhất
B. Không nhận giá trị NULL
C. Phân biệt được từng bộ dữ liệu
*D. Tất cả các đáp án trên đều đúng
Câu 4: Giao thức HTTP hoạt động mặc định trên cổng (port) nào?
A. 21
B. 22
*C. 80
D. 443
Câu 5: Câu lệnh SQL nào dùng để lọc dữ liệu sau khi đã gom nhóm với GROUP BY?
A. WHERE
*B. HAVING
C. ORDER BY
D. DISTINCT`,
  },
] as const;
