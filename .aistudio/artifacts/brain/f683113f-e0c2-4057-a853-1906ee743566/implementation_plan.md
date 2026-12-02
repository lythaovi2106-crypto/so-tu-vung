# Kế hoạch nâng cấp Sổ Từ Vựng & Mạng Xã Hội Từ Vựng Vô Hạn

## 1. Mục tiêu & Phạm vi tích hợp

- **Tích hợp đầy đủ vào ứng dụng web chính**: Chuyển toàn bộ trải nghiệm **Sổ Từ Vựng** vào ứng dụng web chính trên nền tảng React + TypeScript + Tailwind CSS, giữ nguyên hệ thống giao diện tối giản (Light / Dark / Auto, 5 bảng màu chủ đạo + màu tùy chỉnh, bộ font tiếng Việt `Be Vietnam Pro`, `Literata`, `Noto Sans`).
- **Tương thích ngược 100% dữ liệu người dùng**: Đọc, ghi và đồng bộ trực tiếp trên các khóa lưu trữ hiện hữu (LocalStorage, IndexedDB, cấu hình AI cá nhân, đồng bộ GitHub Secret Gist, định dạng thẻ từ/cụm từ/ngữ pháp, FSRS-5, và tiến độ TOEIC 30 ngày) để người dùng không mất bất kỳ dữ liệu nào khi nâng cấp.
- **Tách riêng Bảng Tin khỏi Trang chủ**: Loại bỏ phần Context Feed nhúng khỏi Trang chủ để Trang chủ gọn gàng (tổng quan hôm nay, vòng tiến độ, thẻ TOEIC 30 ngày, chỉ số học tập, bộ từ, từ mới thêm và mẹo học). Bổ sung mục điều hướng độc lập **Bảng Tin** trên thanh bên máy tính và thanh điều hướng đáy trên di động.

---

## 2. Kiến trúc tổng thể

```
+-------------------------------------------------------------------+
|                        SỔ TỪ VỰNG (WEB APP)                       |
+--------------------+----------------------------------------------+
| Thanh điều hướng   | Khu vực làm việc chính                       |
| - Trang chủ        |                                              |
| - Bảng Tin (Mới)   |  [Trang chủ]  [Bảng Tin]  [Ôn tập]  [TOEIC]  |
| - Ôn tập (FSRS-5)  |  [Bộ từ]     [Ngữ pháp]  [Trò chơi]         |
| - TOEIC 30 ngày    |  [Thêm từ]    [Thư viện]  [Thống kê]         |
| - Bộ từ / Ngữ pháp |  [Phương pháp]            [Cài đặt]          |
| - Trò chơi / Khác  |                                              |
+--------------------+----------------------------------------------+
                                 |
          +----------------------+----------------------+
          |                      |                      |
          v                      v                      v
+-------------------+  +-------------------+  +-------------------+
| Kho Dữ Liệu Chung |  | Thuật Toán Bảng   |  | Bộ Phát Âm Thanh  |
| - LocalStorage    |  | Tin & FSRS-5      |  | & Micro Shadowing |
| - IndexedDB       |  | - Điểm ưu tiên    |  | - Popover lặp từ  |
| - GitHub Gist     |  | - Đa dạng 5 loại  |  | - Nghỉ 1/1.5/2s   |
| - Cấu hình AI     |  | - Hàng đợi Lơ mơ  |  | - Web Speech API  |
+-------------------+  +-------------------+  +-------------------+
```

---

## 3. Thiết kế chi tiết Tab Bảng Tin Từ Vựng (Infinite Social Feed)

### 3.1. Thanh nhịp độ & Bộ lọc đầu trang (Mindful Scrolling Header)
- **Bộ đếm phiên học**: Hiển thị số từ đã ôn/tương tác trong phiên hiện tại (`Đã ôn: X từ trong phiên này`) với chữ số cân hàng (tabular numerals).
- **Nhóm bộ lọc nhanh**: 4 nút chuyển lọc tức thời gồm `Tất cả`, `Quan trọng`, `Hay quên`, và `Chỉ làm Quiz`.
- **Cuộn vô hạn (Infinite Scroll)**: Tự động sinh và nối thêm các lô thẻ mới mượt mà khi người dùng cuộn gần cuối trang bằng cơ chế quan sát vùng nhìn (Intersection Observer), giữ nguyên vị trí cuộn và trạng thái các thẻ phía trên.

### 3.2. Thuật toán xếp hạng, phân phối & chống lặp
- **Chấm điểm ưu tiên**:
  1. Từ vừa bấm `Lơ mơ` trong phiên (được đưa vào hàng đợi ưu tiên xuất hiện lại sau **3–5 thẻ** kế tiếp dưới một **định dạng thẻ khác**).
  2. Từ có số lần quên cao (`lapses`) hoặc độ khó FSRS cao.
  3. Từ đến hạn ôn tập theo lịch FSRS-5.
  4. Từ được ghim `Quan trọng`.
  5. Từ đã thuộc lâu ngày (trộn ngẫu nhiên khoảng **15%** để ôn nhắc nhẹ, tránh quên dài hạn).
- **Quy tắc đa dạng hóa**:
  - Không bao giờ xếp 2 thẻ cùng định dạng nằm liền kề nhau.
  - Trong mọi chuỗi 5 thẻ liên tiếp phải có tối thiểu 3 định dạng thẻ khác nhau.

### 3.3. 5 Định dạng thẻ học thuật chuyên sâu (100% tiếng Việt)

| STT | Định dạng thẻ | Cấu trúc nội dung & Trải nghiệm tương tác |
| :--- | :--- | :--- |
| 1 | **Thẻ Tin Nhanh Từ Vựng** *(Vocab Flash Post)* | Hiển thị từ vựng, IPA và nhãn trạng thái gọn gàng (tách bằng dấu chấm giữa `·`, không lạm dụng khung viên thuốc). Kèm 1 câu ví dụ hoàn chỉnh trong ngữ cảnh công việc/giao tiếp/đời sống. Nghĩa tiếng Việt được làm mờ mặc định, chạm vào mới mở rõ để kích thích phản xạ nhớ. |
| 2 | **Thẻ Đoạn Văn Ngữ Cảnh** *(Context Reading Post)* | Đoạn văn 3–4 câu tự nhiên chứa 1–3 từ vựng mục tiêu được tô sáng (mỗi từ xuất hiện tối đa 2 lần, kết hợp linh hoạt đại từ/dạng từ để không gượng gạo). Nghĩa toàn đoạn ẩn dưới nút lật/mở. Bên dưới là câu hỏi đọc hiểu nhanh 3 lựa chọn; khi chọn hiện giải thích chi tiết bằng tiếng Việt và 1–2 collocations / sắc thái dùng từ. |
| 3 | **Thẻ Mini-Quiz / Điền Khuyết** *(Interactive Poll/Quiz Post)* | Thiết kế theo dạng bình chọn (Poll) trên mạng xã hội với 1 câu tình huống thực tế có chỗ trống (`_____`) và 3 phương án. Khi bấm chọn, hiển thị ngay đúng/sai, thanh phần trăm bình chọn mô phỏng, kèm giải thích ngắn gọn vì sao từ đó hợp ngữ cảnh và ghi chú cụm từ đi kèm. |
| 4 | **Thẻ Thử Thách Đọc Thành Tiếng** *(Pronunciation / Shadowing Post)* | Mời người dùng đọc to từ vựng hoặc cụm/câu ngắn. Tích hợp nút nghe mẫu, nút mở Popover lặp âm thanh, nút ghi âm chấm khớp giọng nói qua micro trình duyệt (Web Speech API) hiển thị độ khớp từ thực tế, **kèm nút tự xác nhận `[Đã đọc chuẩn]`** để dùng mượt mọi lúc kể cả khi thiết bị không có micro hoặc môi trường ồn. |
| 5 | **Thẻ Cụm Từ & Tin Tức Chuyên Ngành** *(Collocation / Micro-News Post)* | Gom 2–3 từ vựng đã lưu có cùng chủ đề vào một mẩu tin vắn thực tế hoặc bảng cụm từ đi kèm (collocations) có nghĩa tiếng Việt, ghi chú ngữ vực và cảnh báo bẫy dịch từng chữ từ tiếng Việt (`≠ TV`). |

### 3.4. Thanh tương tác Mạng Xã Hội ở chân mỗi thẻ
- **Nghe & Lặp âm thanh**: Nghe nhanh từ vựng, mở Popover lặp lại phát âm, hoặc bấm `Nghe cả đoạn` (hỗ trợ tốc độ `0.8x` và `1.0x`).
- **Ghim Quan trọng**: Bật/tắt ghim từ quan trọng để tăng trọng số xuất hiện trên Bảng Tin.
- **Điều chỉnh thuật toán**:
  - `Đã nhớ`: Ghi nhận mức nhớ tốt vào FSRS-5, đẩy lịch ôn ra xa và giảm tần suất xuất hiện trên Bảng Tin.
  - `Lơ mơ`: Ghi nhận cần củng cố vào FSRS-5 và lên lịch để từ xuất hiện lại sau 3–5 lần cuộn ở một dạng thẻ khác.

---

## 4. Sửa lỗi & Cải thiện UX từ phiên bản cũ

1. **Chặn lộ đáp án tuyệt đối**: Tiêu đề thẻ chỉ hiển thị từ tiếng Anh, từ loại và trạng thái học. Nghĩa tiếng Việt chỉ xuất hiện sau khi người dùng trả lời câu hỏi, chạm vào vùng làm mờ (spoiler), hoặc mở mục `"Hiện đáp án và dịch ý"`.
2. **Sửa lỗi tràn khung biểu tượng minh họa**: Thay thế cơ chế `float` dễ tràn viền bằng bố cục lưới/hàng ngang có kiểm soát tràn khung (`overflow: hidden` và căn chỉnh khoảng cách hợp lý), đảm bảo ảnh/emoji luôn nằm gọn bên trong viền thẻ trên cả màn hình máy tính và điện thoại.
3. **Sửa lỗi gọi hàm phát âm**: Thay thế lời gọi lỗi cũ bằng dịch vụ phát âm thống nhất hỗ trợ chọn giọng Anh-Anh / Anh-Mỹ, điều chỉnh tốc độ, và ngắt sạch hàng đợi phát âm khi chuyển thẻ hoặc cuộn đi chỗ khác.
4. **Cơ chế `"Đổi ngữ cảnh"` linh hoạt**: Khi có API key AI cá nhân, hệ thống tạo ngữ cảnh mới sâu sắc theo đúng từ đang học và lưu vào thẻ; khi chưa cấu hình AI, vẫn hỗ trợ xoay vòng qua nhiều kịch bản ngữ cảnh địa phương tự nhiên thay vì chỉ 1 mẫu câu cứng.

---

## 5. Popover Kiểm Soát Nhịp Độ & Lặp Âm Thanh (Audio Repeat)

- **Hiển thị dạng Popover neo sát ngữ cảnh**: Khi người dùng chạm vào từ được tô sáng trong đoạn văn hoặc bấm nút lặp âm thanh trên bất kỳ thẻ nào, một Popover gọn nhẹ xuất hiện ngay cạnh phần tử đó (tự điều chỉnh vị trí để không bị che khuất hoặc tràn mép màn hình).
- **Các tùy chọn trong Popover**:
  - **Số lần lặp**: `1x` (mặc định) · `3x` · `5x` · `∞` (lặp vô hạn cho đến khi bấm Dừng, đóng Popover, chuyển tab hoặc cuộn thẻ ra khỏi màn hình).
  - **Khoảng nghỉ Shadowing giữa các lần đọc**: `1.0s` · `1.5s` · `2.0s`.
  - **Chế độ tốc độ xen kẽ**: Bật/tắt chu kỳ `Chuẩn (1.0x) → Chậm (0.75x) → Chuẩn (1.0x)`.
  - **Hiển thị tiến độ trực tiếp**: Cho biết đang phát lượt thứ mấy trên tổng số lượt và nút `Dừng` tức thời.
- **Nghe cả đoạn**: Nút phát toàn bộ đoạn văn ngữ cảnh kèm công tắc chọn nhanh tốc độ `0.8x` / `1.0x`.

---

## 6. Bảo toàn đầy đủ các phân hệ hiện có

Toàn bộ các tính năng hiện tại của Sổ Từ Vựng được đưa vào ứng dụng chính đồng bộ và giữ nguyên luồng dữ liệu:
- **Ôn tập FSRS-5** (gõ từ, chọn nghĩa, điền khuyết, nghe, tự đánh giá 4 mức).
- **TOEIC 30 ngày (Hackers)**: Lộ trình 30 ngày, 3 mức từ vựng, kiểm tra trắc nghiệm và đồng bộ thẻ vào sổ.
- **Bộ từ & Thư mục, Thư viện, Ngữ pháp & Sơ đồ tư duy, Thêm từ (AI / Chatbot miễn phí / Hộp chờ / Nhập TSV), Trò chơi, Thống kê biểu đồ, Phương pháp & Cài đặt (Giao diện, Thông báo nhắc học, Backup JSON, GitHub Secret Gist Sync, AI Key)**.

---

## 7. Kế hoạch kiểm chứng sau khi triển khai

1. **Kiểm tra biên dịch & cú pháp**: Chạy kiểm tra build TypeScript/Vite và linter để đảm bảo không còn lỗi import, kiểu dữ liệu hay cú pháp.
2. **Kiểm tra tương thích dữ liệu**: Xác minh ứng dụng đọc đúng dữ liệu cũ từ `sotuvung:v1:local` / IndexedDB `sotuvung` và cho phép tải thử bộ từ mẫu khi kho trống.
3. **Kiểm tra thực tế trên trình duyệt & lỗi console**:
   - Kiểm tra điều hướng giữa Trang chủ sạch sẽ và tab Bảng Tin độc lập trên cả giao diện máy tính và di động.
   - Xác minh nghĩa tiếng Việt bị ẩn hoàn toàn trước khi trả lời hoặc mở spoiler; phần ảnh/biểu tượng không tràn khung.
   - Kiểm tra cuộn vô hạn sinh thẻ mới liên tục, đảm bảo không có 2 thẻ cùng loại kề nhau và thuật toán `Lơ mơ` đưa từ quay lại sau 3–5 thẻ ở định dạng khác.
   - Kiểm tra Popover Audio Repeat (`1x/3x/5x/∞`, nghỉ `1.0s/1.5s/2.0s`, xen kẽ `1.0x/0.75x`), phát toàn đoạn `0.8x/1.0x`, tự động dừng khi cuộn đi hoặc chuyển tab, và xác nhận Shadowing cả hai chế độ micro + nút tự xác nhận không phát sinh lỗi console.
