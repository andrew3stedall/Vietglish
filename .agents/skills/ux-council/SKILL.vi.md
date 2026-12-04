---
name: ux-council
description: Kích hoạt kỹ năng này nếu người dùng nói 'ux-council' hoặc 'ux council'. Cải thiện UX của ứng dụng theo kiểu leo đồi với một hội đồng người đánh giá, chấm điểm ảnh chụp màn hình thật so với các ứng dụng tham chiếu cho đến khi mọi người đánh giá đều cho điểm đạt mục tiêu.
---

# Hội đồng UX (UX Council)

Chạy kỹ năng `council` như một quá trình leo đồi (hill climb) về trải nghiệm
người dùng. Tuân thủ mọi quy tắc của council (đại biểu, vòng, điểm, mô tả PR,
giới hạn phạm vi); kỹ năng này chỉ thay đổi thứ được đánh giá và thời điểm
dừng leo.

## Công nghệ (Stack)

Giao diện được viết bằng React, xây dựng với UI SDK của Vercel
(`@ui-sdk/react`, tài liệu tại `node_modules/@ui-sdk/react/docs/llms.txt`) và
shadcn/ui. Các bản sửa phải dùng những thứ này: ưu tiên component có sẵn của
UI SDK hoặc shadcn thay vì tự viết markup, và không thêm thư viện UI hay thư
viện styling nào khác. Người đánh giá cần chỉ ra những chỗ UI không tuân theo
chúng.

## Thiết lập

1. **Mục tiêu.** Dùng điểm mà người dùng đưa ra ("ux council to 9.5").
   Mặc định: 9.
2. **Phạm vi.** Liệt kê các màn hình và luồng được đánh giá. Mặc định: mọi màn
   hình trong ứng dụng, bao gồm từng màn hình ngôn ngữ và mọi trạng thái của
   một luồng (trống, đang tải, đang hoạt động, lỗi, thành công).
3. **Tham chiếu.** Đọc `docs/research/ux-references.md`. Nếu tệp này chưa có,
   chạy kỹ năng `research` để chọn 2-3 ứng dụng được thiết kế tốt, gần với ứng
   dụng này nhất về mục đích, kèm lý do, đường dẫn, và ảnh chụp màn hình hoặc
   cách chụp chúng, rồi lưu vào đó. Tái sử dụng tệp này ở các lần chạy sau; chỉ
   làm mới khi người dùng yêu cầu.
4. **Định hướng.** Chuyển mọi ghi chú về gu thẩm mỹ của người dùng ("giữ cho
   nhiều màu sắc", "đừng di chuyển thanh điều hướng") tới mọi người đánh giá,
   ở mọi vòng.

## Ảnh chụp màn hình

Ở mỗi vòng, tự chụp ảnh màn hình thật bằng công cụ trình duyệt hoặc
computer-use. Không bao giờ đánh giá chỉ dựa trên mã. Bao quát từng màn hình
trong phạm vi ở chế độ sáng và tối, ở độ rộng điện thoại (390px) và máy tính
(1440px), cùng các góc nhìn tương tự của các ứng dụng tham chiếu. Giữ bộ ảnh
của vòng 1 làm bộ ảnh "trước".

## Chấm điểm

Mỗi người đánh giá chấm điểm ứng dụng này và từng ứng dụng tham chiếu trên
thang 1-10, lấy một chữ số thập phân, ở mọi hạng mục:

- **Phân cấp thị giác (Hierarchy)**: mắt nhìn ngay vào điều quan trọng; các
  vùng phụ lùi về phía sau.
- **Bố cục và khoảng cách**: căn chỉnh, nhịp điệu, không có gì lộn xộn.
- **Kiểu chữ (Typography)**: cỡ chữ, độ đậm và độ dễ đọc.
- **Màu sắc và độ tương phản**: dễ đọc ở cả hai giao diện, dùng màu có chủ
  đích.
- **Tính nhất quán**: nhãn, độ bo góc, biểu tượng, phông chữ và chỉ báo khớp
  nhau giữa các màn hình.
- **Dễ sử dụng**: hành động chính rõ ràng, ít bước, phản hồi rõ ràng, dễ khắc
  phục khi thao tác sai; nút trông giống nút.
- **Trạng thái và khả năng đáp ứng (responsive)**: có trạng thái trống, đang
  tải, lỗi và thành công; hoạt động ở mọi độ rộng; khi văn bản bị cắt bớt thì
  phần bị cắt là phần ít quan trọng nhất.
- **Khả năng tiếp cận (Accessibility)**: bàn phím, trạng thái focus, trình đọc
  màn hình, vùng chạm.

Yêu cầu các bản sửa cụ thể, có thứ tự ưu tiên, không phải nhận xét chung chung
về gu thẩm mỹ.

Đừng cho người đánh giá biết điểm mục tiêu hay việc đây là một quá trình leo
đồi; chỉ yêu cầu họ chấm điểm trung thực. Khởi động một người đánh giá mới ở
mỗi vòng. Điểm số có độ nhiễu: hãy dùng điểm của các ứng dụng tham chiếu làm
thước đo ở mỗi vòng.

## Quá trình leo đồi

Hoàn thành khi mọi người đánh giá cho ứng dụng này ít nhất bằng điểm mục tiêu
ở mọi hạng mục và chấm nó bằng hoặc cao hơn mọi ứng dụng tham chiếu.

Ở mỗi vòng, khởi động song song tất cả thành viên hội đồng, với mức suy luận
cao. Không chạy theo từng giai đoạn hay để kết quả của một người đánh giá quyết
định việc có chạy những người còn lại hay không: gu của một người đánh giá đơn
lẻ sẽ trôi dạt và đổi qua đổi lại giữa các vòng. Lấy trung bình điểm của họ
theo từng hạng mục và sửa trước những vấn đề mà họ cùng đồng ý. Nếu người dùng
yêu cầu chạy theo giai đoạn, hãy xác nhận đó đúng là ý của họ trước khi chỉ
chạy một người đánh giá.

Dừng lại sau 8 vòng nếu vẫn chưa đạt mục tiêu và báo cáo điểm số bị chững lại
ở đâu.

Nếu người dùng nâng mục tiêu sau một lần leo đồi thành công, hãy giữ phần việc
đã hoàn thành ở trạng thái có thể merge: tạo một worktree mới và xếp chồng PR
mới lên PR trước đó.

## Báo cáo

Trong phần mô tả PR (hoặc câu trả lời cuối cùng nếu không có PR), đặt một bảng
hội đồng gồm một hàng cho mỗi người đánh giá và mỗi hạng mục ở từng vòng, một
hàng trung bình, điểm của các ứng dụng tham chiếu đặt bên cạnh, cùng ảnh chụp
màn hình trước/sau có chú thích bằng mũi tên và một ghi chú ngắn cho mỗi thay
đổi, để người dùng thấy ngay những gì đã được cải thiện.
