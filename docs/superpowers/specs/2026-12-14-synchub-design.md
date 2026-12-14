# SyncHub: thiết kế

Ngày: 2026-12-14 · Prototype UI: https://claude.ai/artifact/SBeXtnLeADsqDF6cT5MFJZ (canvas "Data Sync — UI prototype", 4 artboard)

## 1. Mục đích

Một app nhỏ, **nội bộ**, dùng để đồng bộ object giữa các kho lưu trữ. Phase 1 chỉ hỗ trợ **S3 và S3-compatible** (AWS S3, MinIO, Cloudflare R2, Wasabi). Phase 2 thêm Google Drive, Phase 3 thêm đồng bộ hai chiều. Thiết kế chừa chỗ cho hai phase đó nhưng chưa làm bây giờ.

**Cách dùng** (user mô tả): app **không chạy thường trực**. Khi cần sync, người dùng bật app lên (`docker compose up`), tạo connection và job (hoặc dùng lại cái đã có), chạy, xem kết quả, rồi tắt app. Chỉ chạy **một bản** trên một máy trong mạng nội bộ, để kết nối được tới MinIO on-prem (ví dụ `http://10.0.0.21:9000`).

Thành công: người không rành dòng lệnh cũng tạo và chạy được job S3 → S3 qua giao diện, thấy tiến độ và lỗi. Mirror không bao giờ xoá hàng loạt ở đích ngoài ý muốn.

## 2. Mục tiêu, ngoài phạm vi, điều không được xảy ra

**Mục tiêu (phase 1)**: bám theo 4 màn hình của prototype, bỏ phần lịch chạy:
1. **Sync jobs**: danh sách job, 4 thẻ thống kê 30 ngày, lọc theo trạng thái, tìm theo tên hoặc bucket.
2. **Chi tiết job & run**: thông tin nguồn và đích, run hiện tại (tiến độ, số copy/delete/skip, tốc độ, lỗi), file log lọc theo thao tác, lịch sử run. Các nút: Dry run, Chạy ngay, Huỷ run đang chạy, Xoá job.
3. **Tạo sync job (wizard)**: Nguồn → Đích → Chế độ & bộ lọc → Xem trước (dry run) → Tạo.
4. **Connections**: danh sách connection, thêm, sửa, xoá, kiểm tra kết nối. Connection và job **được lưu lại** giữa các lần bật app, nên lần sau không phải nhập lại. Credential được mã hoá và không bao giờ hiển thị lại. *(Lựa chọn của mình.)*

**Ngoài phạm vi phase 1**:
- **Lịch chạy tự động**: app chỉ bật khi cần, nên job chỉ chạy khi người dùng bấm.
- Google Drive, OneDrive, SFTP. **UI không hiển thị gì về các tính năng chưa làm** (không banner "đang phát triển", không ô "Sắp có", không tuỳ chọn Two-way bị disable) *(user quyết định)*.
- Đồng bộ hai chiều.
- Đăng nhập, phân quyền.
- Thông báo qua email/Slack.
- Trang "Cài đặt".
- Sửa job sau khi tạo: muốn đổi thì xoá rồi tạo lại.

**Điều không được xảy ra (kể cả khi "chạy được")**:
- Mirror xoá ở đích nhiều hơn ngưỡng mà không có người xác nhận.
- Credential lộ ra UI, API response, log hoặc tham số dòng lệnh (`ps`).
- Hai run của cùng một job chạy chồng lên nhau.
- Tắt app giữa chừng làm run "treo" mãi ở trạng thái Running, hoặc lần bật sau app tự chạy tiếp những run cũ mà không ai bấm.

## 3. Ràng buộc

- Chạy bằng Docker Compose, **một container**, trong mạng nội bộ. Không dùng dịch vụ cloud nào.
- Một run có thể kéo dài nhiều phút đến nhiều giờ và chuyển hàng chục GB. Không được chạy trong request của Next.js; tắt tab trình duyệt thì run vẫn phải chạy tiếp.
- Quy mô: một nhóm nhỏ, vài chục job, mỗi run tối đa khoảng trăm nghìn object.

## 4. Các phương án đã cân nhắc

| Phương án | Đánh đổi | Kết quả |
|---|---|---|
| **A. App gọi rclone** | rclone có sẵn S3/MinIO/R2, multipart, retry, dry run, `--max-delete`, include/exclude, checksum. Phase 2 và 3 có sẵn (`drive`, `bisync`). Đổi lại phải đóng gói binary và parse log JSON. | **Đã chọn** |
| B. Tự viết engine bằng AWS SDK v3 | Kiểm soát chi tiết hơn, nhưng nhiều code hơn hẳn, dễ có bug ở đúng phần xoá file, và phải viết lại cho mỗi provider. | Bỏ |
| C. Không làm app, dùng rclone CLI + script | Nhanh nhất, nhưng không có giao diện và lịch sử run; chỉ người quen dòng lệnh dùng được. | Bỏ (user chọn app) |
| Postgres / Redis làm DB và hàng đợi | Thêm service phải vận hành; không cần cho một bản chạy theo nhu cầu. | Bỏ, dùng SQLite (user chọn) |
| Worker là container riêng | Chỉ cần khi app chạy thường trực hoặc cần nhiều worker. | Bỏ, worker chạy chung tiến trình với Next.js |

## 5. Kiến trúc

```
                 ┌─────────── một container ───────────┐
 trình duyệt ──► │  Next.js (UI + server actions)       │
                 │     └─ runner (chạy nền, cùng process)── rclone (child process) ──► S3 / MinIO
                 │  SQLite /data/synchub.db (volume)    │
                 └──────────────────────────────────────┘
```

- **Một repo, một image, một container.** Image gồm Node LTS, bản build Next.js và binary rclone đã pin version.
- **Next.js** (App Router, TypeScript): các trang đọc dữ liệu qua Server Components; thao tác (tạo job, chạy, huỷ…) qua server actions; một route GET để UI poll tiến độ mỗi 2s. Không dùng WebSocket/SSE.
- **Runner**: một vòng lặp nền chạy **trong cùng tiến trình Next.js**, khởi động qua `instrumentation.ts` (`register()`, chỉ ở runtime `nodejs`, có cờ trên `globalThis` để không bị khởi động hai lần). Cứ mỗi 1s, runner nhận run đang chờ (bảng `runs`), chạy rclone dạng child process và ghi tiến độ vào DB. Số run chạy song song tối đa: `MAX_PARALLEL_RUNS` (mặc định 2).
- **SQLite** qua `better-sqlite3` + Drizzle: file `/data/synchub.db` trên named volume, `journal_mode=WAL`, `busy_timeout=5000`. Migration chạy khi app khởi động.
- **Khi bật app**: (1) chạy migration; (2) mọi run còn `checking|running` chuyển thành `failed`, lý do "app đã tắt khi run đang chạy"; mọi run `queued` chuyển thành `cancelled`, lý do "app đã tắt trước khi run bắt đầu" (để app không tự chạy những gì không ai bấm); (3) dọn dữ liệu cũ (xem §6); (4) khởi động runner.
- **Khi tắt app** (SIGTERM / SIGINT, ví dụ `docker compose stop`): huỷ các rclone đang chạy, các run đó chuyển thành `cancelled`, lý do "app tắt". Nếu tiến trình bị kill cứng thì bước (2) ở lần bật sau sẽ dọn.

## 6. Dữ liệu

```
connections   id, name (unique), type ('s3'), provider ('AWS'|'Minio'|'Cloudflare'|'Other'),
              region, endpoint?, path_style bool,
              secret_enc (blob: JSON {accessKeyId, secretAccessKey} đã mã hoá),
              key_hint ('…R7QX'), last_check_at?, last_check_ok?, last_check_error?, created_at
jobs          id ('job_' + 4 hex), name (unique), mode ('copy'|'mirror'),
              src_connection_id, src_bucket, src_prefix, dst_connection_id, dst_bucket, dst_prefix,
              compare ('checksum'|'modtime'|'size'), include (JSON), exclude (JSON),
              transfers int (mặc định 8), delete_threshold_pct real (mặc định 5),
              draft bool, created_at
runs          id integer autoincrement (hiển thị #1284), job_id, trigger ('manual'|'dry_run'),
              status ('queued'|'checking'|'running'|'success'|'partial'|'failed'|'cancelled'|'blocked'),
              status_reason?, approved_delete int? (số file xoá đã được người duyệt; null = chưa duyệt),
              planned_copy, planned_delete, planned_skip, dst_total,
              copied, deleted, errors, bytes_done, bytes_total, speed_bps, eta_s,
              cancel_requested bool, created_at, started_at?, finished_at?
run_files     run_id, path, op ('copy'|'delete'), size?, result ('ok'|'error'|'planned'), message?
```

- **Credential** được mã hoá AES-256-GCM (`node:crypto`), khoá 32 byte **tự sinh ngẫu nhiên** lần đầu bật app và lưu ở `/data/app_secret` (quyền 600, cạnh file DB), các lần sau đọc lại *(user chọn: không phải tự tạo khoá)*. Có env `APP_SECRET` (32 byte, base64) thì dùng env thay cho file. Đánh đổi: khoá nằm cùng volume với DB, nên ai lấy được cả volume thì giải mã được; mã hoá chỉ bảo vệ khi file DB bị copy hoặc backup riêng ra ngoài. Không bao giờ trả `secret_enc` qua server action, route hay props. UI chỉ hiện `key_hint`. Mất file khoá (ví dụ xoá volume rồi chỉ khôi phục DB) thì phải nhập lại credential; sao lưu phải lấy cả `synchub.db` lẫn `app_secret`.
- **`run_files`**: chỉ lưu file copy, delete, lỗi, và mẫu file dự kiến của bước kiểm tra (`planned`: tối đa 20 file copy và 200 file xoá; chỉ hiển thị ở dry run và run bị chặn). Không lưu file skip. Mỗi run lưu tối đa `RUN_FILES_LIMIT` (10.000) dòng không phải lỗi; dòng lỗi luôn được ghi.
- **Dọn dữ liệu** (khi bật app): xoá run đã kết thúc quá `RUN_RETENTION_DAYS` (30) ngày, và job nháp tạo quá 24h trước.
- **Ràng buộc**: partial unique index trên `runs(job_id)` với `WHERE status IN ('queued','checking','running')`, đảm bảo mỗi job có tối đa một run đang hoạt động.

## 7. Luồng chính

### 7.1 Gọi rclone an toàn
- Remote được khai báo **bằng biến môi trường** của child process (`RCLONE_CONFIG_SRC_TYPE=s3`, `…_PROVIDER`, `…_ACCESS_KEY_ID`, `…_SECRET_ACCESS_KEY`, `…_REGION`, `…_ENDPOINT`, `…_FORCE_PATH_STYLE`, `…_ENV_AUTH=false`, `…_UPLOAD_CUTOFF=32M`, `…_CHUNK_SIZE=16M`). Không ghi file config, không đặt secret trong tham số dòng lệnh, không kế thừa các biến `AWS_*` của tiến trình cha.
- Đường dẫn: `src:<bucket>/<prefix>` → `dst:<bucket>/<prefix>`. Prefix được bỏ `/` ở đầu và cuối; prefix rỗng nghĩa là cả bucket.
- Cờ chung: `--use-json-log --log-level INFO --stats 2s --stats-log-level NOTICE --transfers <n> --retries 3 --low-level-retries 10`.
- Bộ lọc dùng `--filter`: trước hết `- <exclude>` cho từng pattern exclude, sau đó `+ <include>` cho từng pattern include, và thêm `- **` ở cuối nếu có include.
- So sánh: `checksum` → `--checksum` (ETag/MD5), `modtime` → mặc định của rclone, `size` → `--size-only`. Bỏ lựa chọn "Checksum SHA-256" của prototype, vì S3 không có sẵn SHA-256 nên phải tải toàn bộ file về để tính.
- Xác thực: phase 1 **chỉ dùng access key**. Bỏ tab "IAM Role" của prototype.
- **Multipart bắt buộc cho file lớn**: domain/proxy của team chặn request upload > 100MB, nên file > 32MiB luôn được tải lên bằng multipart, mỗi phần 16MiB (rclone chỉ tự tăng cỡ phần khi file > ~156GiB để không vượt 10.000 phần). Bộ nhớ tối đa khoảng `transfers × 4 × 16MiB` mỗi run.
- Mọi message lấy từ rclone, trước khi lưu vào DB, phải qua `redact()` để thay các secret đã biết bằng `***`.

### 7.2 Một run (đã kiểm chứng với log thật của rclone v1.76.1)
1. **Checking**: chạy song song `rclone size --json` cho nguồn và đích (kèm bộ lọc) để lấy số object. Sau đó chạy `copy|sync --dry-run` và đếm từ log: các dòng `"skipped":"copy"` là `planned_copy` (cộng `size` vào `bytes_total`), các dòng `"skipped":"delete"` là `planned_delete`. Tính `planned_skip = max(0, số object nguồn − planned_copy)` và lưu `dst_total`.
2. Nếu `trigger = 'dry_run'` thì đặt `success` và dừng ở đây.
3. **Bảo vệ xoá** (chỉ Mirror): nếu `planned_delete / dst_total × 100 > delete_threshold_pct` (khi `dst_total = 0` mà vẫn có file cần xoá thì coi là 100%) và chưa được duyệt (`approved_delete` là null hoặc nhỏ hơn `planned_delete`), run chuyển sang `blocked`, lý do "vượt ngưỡng xoá: X file (Y%)". UI có nút **"Chạy và cho phép xoá X file"**: nút này tạo một run mới với `approved_delete = X`. Run mới vẫn tự dry run lại, và nếu số file sẽ xoá lớn hơn X thì lại bị `blocked`. Mỗi lần duyệt chỉ có hiệu lực cho đúng run đó.
4. **Running**: chạy thật, Mirror thêm `--max-delete <planned_delete>` làm lưới an toàn thứ hai. Đọc từng dòng log (rclone ghi log ra stderr):
   - dòng stats → cập nhật `copied/deleted/errors/bytes_done/speed_bps/eta_s`, tối đa một lần mỗi 2s;
   - `"Copied (new)"`, `"Copied (replaced existing)"`, `"Deleted"`, `level=error` → ghi `run_files` theo lô.
   - Mỗi 2s kiểm tra `cancel_requested`; nếu bật thì kill rclone và chuyển run thành `cancelled`.
5. **Kết thúc**: exit 0 và không có lỗi → `success`; có lỗi nhưng đã copy hoặc xoá được ít nhất một file → `partial`; còn lại → `failed`. `status_reason` lấy `lastError` trong stats hoặc dòng lỗi cuối cùng (đều qua `redact`).
6. **Dry run trong wizard** *(lựa chọn của mình)*: khi người dùng bước sang "Xem trước", app lưu job ở trạng thái **nháp** (`draft=true`) và tạo một run `dry_run`. Bước Xem trước poll run đó. Nút "Tạo job và chạy lần đầu" bỏ trạng thái nháp và tạo run `manual`. Nếu dry run vừa xem cho thấy Mirror vượt ngưỡng, nút đổi thành "Tạo job và cho phép xoá X file", và run được tạo kèm `approved_delete = X`. Danh sách job không hiển thị job nháp.

Thanh phase của prototype (Listing → Diff → Transfer → Verify → Finalize) rút còn **Kiểm tra → Chuyển dữ liệu → Hoàn tất**, vì rclone so sánh trực tiếp nguồn với đích, không có bước baseline riêng.

### 7.3 Nguồn và đích chồng lên nhau
rclone chỉ tự phát hiện trường hợp chồng nhau khi cùng tên remote, mà app luôn dùng hai remote tên khác nhau (`src`, `dst`). Vì vậy khi tạo job, app **từ chối** trường hợp cùng connection, cùng bucket, và prefix bên này bằng hoặc nằm trong prefix bên kia (prefix rỗng chồng lên mọi prefix). Thông báo lỗi: "Nguồn và đích chồng lên nhau — Mirror có thể xoá dữ liệu nguồn".

### 7.4 Connections
- "Kiểm tra kết nối" chạy rclone `lsjson` ngay trong server action, timeout 15s. Có bucket: liệt kê cấp đầu của bucket/prefix và báo "Đọc được bucket · N object ở cấp đầu". Chưa nhập bucket: liệt kê bucket và báo "Kết nối OK · N bucket". Kết quả lưu vào `last_check_*`.
- UI chỉ khẳng định những gì thực sự kiểm tra được (quyền đọc). Quyền ghi sẽ lộ ra ở dry run hoặc run đầu tiên.
- Không cho xoá connection đang được job dùng ("Đang được N job dùng").

## 8. Đăng nhập

**Không có đăng nhập** (user quyết định). Ai truy cập được port 3000 đều có toàn quyền, kể cả duyệt xoá. README ghi rõ: không mở port ra ngoài mạng nội bộ. Credential vẫn được mã hoá và không bao giờ trả về giao diện.

## 9. Triển khai

- `docker-compose.yml`: một service `synchub`, port `3000:3000`, named volume `data:/data` (không dùng bind mount thư mục Windows, vì khoá file của SQLite trên đó không đáng tin), healthcheck `/api/health`. Env khai báo ngay trong compose, không cần file `.env`: `DB_PATH=/data/synchub.db`, `TZ=Asia/Ho_Chi_Minh`, `MAX_PARALLEL_RUNS=2`, `RUN_RETENTION_DAYS=30`, `RUN_FILES_LIMIT=10000`. `stop_grace_period: 30s` để app kịp huỷ run gọn gàng.
- Cách dùng: `docker compose up -d` khi cần, `docker compose stop` khi xong. Dữ liệu nằm trong volume.
- Image: Node 24, `npm ci` và `next build`, binary rclone lấy từ image chính thức `rclone/rclone:1.76.1`, có thêm CLI `sqlite3` để sao lưu.

## 10. Kiểm thử

- Unit: tham số rclone, parser log (fixture là log thật), ngưỡng xoá, chồng nguồn/đích, mã hoá credential, format số liệu.
- Tích hợp: DB SQLite tạm cho mỗi test. `docker-compose.dev.yml` dựng 2 MinIO để chạy run Copy, Mirror, Mirror vượt ngưỡng (phải `blocked`), Mirror đã duyệt, dry run, secret sai, giới hạn `run_files`, huỷ run; khôi phục khi bật app; runner nhận run.
- Kiểm tra tay từng màn hình trên dev, và smoke test bằng Docker.

## 11. Để builder tự quyết

Cấu trúc thư mục chi tiết, thư viện UI (bám style prototype: Inter + JetBrains Mono, màu chính `#155EEF`), chi tiết parse từng loại dòng log.
