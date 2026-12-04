---
name: council
description: Kích hoạt kỹ năng này nếu người dùng nói 'council'.
---

# Hội đồng (Council)

Trước khi kiểm định, hãy xử lý các bình luận PR còn tồn đọng, sửa các lỗi đã
biết và chạy các bước kiểm tra liên quan. Đưa cho hội đồng bản triển khai đã
cập nhật; đừng hoãn các bản sửa đã biết đến khi có kết quả đánh giá. Nếu người
dùng muốn bỏ bản triển khai hiện tại để khám phá ý tưởng mới, hãy bỏ qua việc
sửa phần mã sắp bị thay thế.

Mời ba đại biểu hỗ trợ yêu cầu của người dùng, thường là để đánh giá hoặc góp
ý. Dùng một mô hình mạnh của mỗi nhà cung cấp trong ba nhà cung cấp khác nhau,
với mức suy luận cao. Nếu hướng dẫn của người dùng chỉ định thành viên hội
đồng, hãy dùng các thành viên đó. Nếu không, dùng mô hình cơ sở mới nhất của
mỗi nhà cung cấp, không phải hạng cao cấp phía trên nó:

- Claude: Opus mới nhất (hiện là Claude Opus 5.5)
- GPT: Sol mới nhất (hiện là GPT-6.2 Sol)
- Gemini: Neon mới nhất (hiện là Gemini 4 Neon)

Không bao giờ chọn Claude Fable, GPT Astra hay Gemini Carbon trừ khi người
dùng nêu tên chúng; chúng tốn kém hơn nhiều so với mức người dùng muốn chi cho
việc đánh giá.

Trong T3 Code, dùng `orchestrator_capabilities` để xác định các mô hình, rồi
dùng `delegate_task` để khởi động song song một đại biểu cho mỗi mô hình. Ở môi
trường khác, dùng công cụ tác tử con (subagent) của harness. Nếu không kết nối
được đủ ba nhà cung cấp, hoặc một thành viên được chỉ định không khả dụng, hãy
báo cáo điều đó thay vì dùng mô hình khác thay thế.

Cung cấp cho mỗi đại biểu yêu cầu và ngữ cảnh liên quan. Với việc đánh giá
hoặc góp ý, giữ công việc của họ ở chế độ chỉ đọc. Thu thập phản hồi của họ và
tóm tắt các phát hiện hữu ích, các điểm bất đồng và các bước tiếp theo được đề
xuất.

Đừng ngồi chờ không. Khi một kết quả về, hãy đối chiếu ngay các phát hiện với
mã nguồn và quyết định sửa gì trong lúc các đại biểu khác vẫn đang chạy. Không
chỉnh sửa tệp khi một đại biểu vẫn đang đánh giá cùng bản checkout đó. Nếu
hướng dẫn của người dùng đánh dấu một đại biểu là không chặn (non-blocking),
đừng chờ đại biểu đó; coi kết quả đến muộn là góp ý và không ghi lại điểm của
nó.

Với việc đánh giá mã (code review), yêu cầu mỗi đại biểu cho điểm trên thang 10.
Mỗi lượt đánh giá đầy đủ tính là một vòng.
Một lần đánh giá mới sau khi sửa sẽ bắt đầu một vòng mới.

Nếu công việc kết thúc bằng một pull request, đưa kết quả vào phần mô tả PR.
Đặt phần này trước dòng ghi mô hình và harness ở cuối:

```markdown
## Council review

Rounds: 2

| Delegate | Round 1 | Round 2 |
| --- | --- | --- |
| Claude Opus | 7/10 | 9/10 |
| GPT Sol | 8/10 | 10/10 |
| Gemini Pro | 7/10 | 9/10 |
```

Nếu một đại biểu không cho điểm, ghi `no score`. Không được bịa ra điểm.
Nếu PR đang mở, hãy sửa phần mô tả. Không đăng bình luận cho việc này.
Nếu không có PR, chỉ đưa kết quả đó vào câu trả lời cuối cùng.

Nếu bạn đồng ý với các đề xuất của họ, hãy thực hiện thay đổi rồi yêu cầu một
lần đánh giá mới. Tiếp tục quy trình này cho đến khi tất cả đại biểu hài lòng
với kết quả.

Đừng để các lần đánh giá lặp lại dẫn đến phình phạm vi (scope creep). Nhiệm vụ
của bạn là kiên quyết giữ phạm vi trong giới hạn.
