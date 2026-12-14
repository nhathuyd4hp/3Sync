# SyncHub

Công cụ nội bộ để đồng bộ object giữa các kho S3: Amazon S3, MinIO, Cloudflare R2 và các dịch vụ S3-compatible khác. Bên dưới dùng [rclone](https://rclone.org).

- **Copy**: chép file mới và file đã đổi từ nguồn sang đích, không xoá gì ở đích.
- **Mirror**: làm cho đích giống hệt nguồn. File ở đích mà nguồn không có **sẽ bị xoá**. Nếu số file cần xoá vượt ngưỡng của job (mặc định 5%) thì run dừng lại chờ bạn duyệt.
- **Dry run**: chạy thử. App so sánh nguồn với đích rồi liệt kê file sẽ chép và file sẽ xoá, nhưng **không ghi hay xoá gì cả**.

## Dùng hằng ngày

Cần Docker (Docker Desktop hoặc Docker Engine có Compose).

```bash
docker compose up -d --build   # bật app (lần đầu sẽ build image, mất vài phút)
# mở http://localhost:3000  (port 3000 bận? SYNCHUB_PORT=3020 docker compose up -d)
docker compose stop            # dùng xong thì tắt
```

App chỉ chạy khi bạn bật lên. Không có lịch chạy tự động.

> **Tắt app khi đang có run chạy thì run đó dừng lại**, lần bật sau nó hiện là lỗi "app đã tắt khi run đang chạy" và không tự chạy lại. Lần sau bấm "Chạy ngay" lại là được: rclone chỉ chép tiếp những file còn thiếu hoặc đã đổi.

### Lần đầu dùng
1. Vào **Connections** → **Thêm connection**, nhập access key và secret của từng kho. Bấm **Kiểm tra kết nối** để thử.
2. Vào **Sync jobs** → **Tạo sync job**: chọn nguồn, đích, chế độ, rồi xem trước (dry run) trước khi tạo.

### MinIO chạy trên chính máy này
Từ trong container, `localhost` là chính container đó. Vì vậy endpoint phải là `http://host.docker.internal:<port>`, ví dụ `http://host.docker.internal:9000`.

### Quyền IAM tối thiểu
| Phía | Quyền |
|---|---|
| Nguồn | `s3:ListBucket`, `s3:GetObject` |
| Đích | `s3:ListBucket`, `s3:GetObject`, `s3:PutObject`, `s3:AbortMultipartUpload`, `s3:DeleteObject` (Mirror mới cần quyền xoá) |

### File lớn và giới hạn 100MB
File lớn hơn 32MiB luôn được tải lên theo kiểu **multipart**, mỗi phần 16MiB. Vì vậy app chạy được cả khi domain hoặc proxy chặn request lớn hơn 100MB. File dưới ~156GiB vẫn giữ phần 16MiB; với file lớn hơn, rclone tự tăng cỡ phần cho đủ giới hạn 10.000 phần của S3.

## Bảo mật — đọc trước khi dùng
- **Không có đăng nhập.** Ai mở được trang là dùng được, kể cả xoá dữ liệu bằng Mirror. **Không mở port 3000 ra ngoài mạng nội bộ.**
- Credential được mã hoá (AES-256-GCM) trong database và không bao giờ hiển thị lại trên giao diện.
- **Khoá mã hoá được tự sinh lần đầu bật app và lưu ở `/data/app_secret` trong volume.** Nếu xoá volume hoặc mất file này, mọi credential đã lưu sẽ không đọc được nữa, và bạn phải nhập lại từng connection.
- Muốn tự quản lý khoá thì đặt biến `APP_SECRET` (32 byte, mã hoá base64) trong `docker-compose.yml`. Khi có biến này, app dùng nó thay cho file.

## Sao lưu
Dữ liệu nằm trong volume `data`, gồm database `synchub.db` và khoá `app_secret`. Phải sao lưu **cả hai**: có database mà thiếu khoá thì không giải mã được credential.

```bash
docker compose exec synchub sqlite3 /data/synchub.db ".backup /data/backup.db"
docker compose cp synchub:/data/backup.db ./backup.db
docker compose cp synchub:/data/app_secret ./app_secret
```

Cất `app_secret` ở chỗ an toàn, như một mật khẩu.

## Cấu hình
Các biến môi trường đặt trong `environment:` của `docker-compose.yml`:

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `SYNCHUB_PORT` | `3000` | Port trên máy host (đặt lúc chạy `docker compose`, không phải trong file) |
| `MAX_PARALLEL_RUNS` | `2` | Số run được chạy cùng lúc |
| `RUN_RETENTION_DAYS` | `30` | Lịch sử run cũ hơn số ngày này sẽ bị xoá khi bật app |
| `RUN_FILES_LIMIT` | `10000` | Số dòng file log tối đa lưu cho mỗi run |
| `TZ` | `Asia/Ho_Chi_Minh` | Múi giờ hiển thị |
| `APP_SECRET` | (tự sinh) | Khoá mã hoá credential, xem phần Bảo mật |

## Phát triển

Cần Node 24, rclone 1.76 trên `PATH` và Docker (để chạy MinIO cho test).

```bash
npm ci
docker compose -f docker-compose.dev.yml up -d   # 2 MinIO: localhost:9101 và :9102 (minioadmin/minioadmin)
npm run seed:dev                                 # tạo connection, bucket và job mẫu
npm run dev                                      # http://localhost:3000
npm test                                         # unit + integration (cần MinIO dev)
```

Trên Windows, chạy test từ đường dẫn có ký tự ổ đĩa viết hoa (`D:\...`); dùng `d:\...` thì vitest bị load hai lần.

Icon thương hiệu và icon giao diện lấy từ [thesvg.org](https://thesvg.org) (CC BY 4.0).
