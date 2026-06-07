# NestJS + ESP32 + HiveMQ + Telegram Bot Integration Guide

## Mục tiêu
Tài liệu này hướng dẫn AI tạo một backend NestJS để:
- kết nối với HiveMQ MQTT broker
- nhận dữ liệu telemetry realtime từ ESP32
- lưu và cung cấp dữ liệu thống kê cho giao diện frontend
- gửi cảnh báo / telemetry đến Telegram bot
- cho phép Telegram bot điều khiển máy bơm và sục khí

## Kiến trúc hệ thống

1. **ESP32**
   - Kết nối WiFi
   - Kết nối MQTT đến HiveMQ
   - Publish telemetry: `aquarium/tank1/telemetry`
   - Subscribe command:
     - `aquarium/tank1/command/pump`
     - `aquarium/tank1/command/aerator`
   - Publish trạng thái thiết bị: `aquarium/tank1/state/devices`

2. **HiveMQ Cloud**
   - MQTT broker trung gian
   - NestJS backend đăng ký client MQTT
   - ESP32 và NestJS trao đổi dữ liệu qua HiveMQ

3. **NestJS backend**
   - MQTT service kết nối HiveMQ
   - REST API / WebSocket cho frontend
   - Telegram bot nhận lệnh và gửi cảnh báo
   - Lưu trữ telemetry tạm thời/long term (có thể sử dụng sqlite hoặc db bạn thấy hợp lý)

4. **Frontend thống kê**
   - kết nối realtime qua WebSocket hoặc REST polling (ưu tiên websocket)
   - hiển thị biểu đồ nhiệt độ, pH, mức nước, độ đục
   - hiển thị trạng thái thiết bị

5. **Telegram bot**
   - nhận lệnh điều khiển từ người dùng
   - publish MQTT command đến ESP32
   - gửi thông báo trạng thái và cảnh báo

## Các topic MQTT hiện có trong hệ thống ESP32

- `aquarium/tank1/telemetry`
  - Payload JSON, ví dụ:
    ```json
    {
      "temperature": 26.3,
      "ph": 7.1,
      "distance": 12.4,
      "turbidity": 80.2
    }
    ```

- `aquarium/tank1/command/pump`
  - Payload JSON, ví dụ:
    ```json
    {"state": true}
    ```
    hoặc:
    ```json
    {"state": false}
    ```

- `aquarium/tank1/command/aerator`
  - Payload JSON, ví dụ:
    ```json
    {"state": true}
    ```

- `aquarium/tank1/state/devices`
  - Payload JSON, ví dụ:
    ```json
    {"pump": true, "aerator": false}
    ```
    (ESP32 publish khi kết nối hoặc khi trạng thái thay đổi)

## Hướng dẫn xây dựng backend NestJS

### 1. Khởi tạo dự án NestJS

- Tạo project mới:
  ```bash
  npm i -g @nestjs/cli
  nest new aquarium-backend
  ```

- Cài thêm thư viện MQTT và Telegram:
  ```bash
  npm install mqtt @nestjs/microservices telegraf @nestjs/websockets @nestjs/platform-socket.io
  ```

### 2. Cấu hình MQTT client trong NestJS

- Sử dụng `@nestjs/microservices` hoặc `mqtt` trực tiếp.
- Kết nối đến HiveMQ Cloud với URL `mqtts://<broker-host>:8883` và xác thực username/password.
- Subscribe các topic:
  - `aquarium/tank1/telemetry`
  - `aquarium/tank1/state/devices`

- Xử lý message khi nhận payload JSON.

### 3. Tạo service nhận telemetry

`TelemetryService` nên thực hiện:
- parse dữ liệu từ MQTT
- lưu giữ dữ liệu telemetry trong bộ nhớ hoặc database
- phát dữ liệu realtime cho frontend qua WebSocket
- lưu dữ liệu lịch sử để thống kê
- gửi cảnh báo đến Telegram nếu vượt ngưỡng

### 4. Tạo service điều khiển thiết bị

`DevicesService` nên:
- publish command đến topic `aquarium/tank1/command/pump`
- publish command đến topic `aquarium/tank1/command/aerator`
- cập nhật trạng thái hiện tại khi nhận từ topic `aquarium/tank1/state/devices`
- cung cấp API để frontend gọi điều khiển

### 5. Tạo Telegram bot integration

- Dùng `telegraf` để tạo bot.
- Cấu hình token bot bằng biến môi trường: `TELEGRAM_BOT_TOKEN`
- Xử lý command cơ bản:
  - `/devices_status` → trả về trạng thái hiện tại của pump/aerator và thông tin cảm biến mới nhất
  - `/pump_on`, `/pump_off`
  - `/aerator_on`, `/aerator_off`
  - `/telemetry` → gửi giá trị realtime hiện tại
- Khi bot nhận lệnh, publish MQTT command tương ứng.
- Khi dữ liệu telemetry vượt ngưỡng nguy hiểm, bot tự gửi cảnh báo.

### 6. Tạo API cho frontend

#### REST endpoint ví dụ

- `GET /api/telemetry/latest`
  - trả về giá trị telemetry mới nhất
- `GET /api/telemetry/history?from=...&to=...`
  - trả về lịch sử thống kê
- `GET /api/devices/state`
  - trả về trạng thái pump/aerator hiện tại
- `POST /api/devices/pump`
  - body: `{ "state": true }`
- `POST /api/devices/aerator`
  - body: `{ "state": false }`

#### WebSocket / Socket.IO

- Tạo gateway để frontend nhận realtime update ngay khi MQTT message tới.
- Phát event như `telemetry.update` và `devices.state`.

### 7. Dữ liệu thống kê và cảnh báo

- Lưu trữ telemetry tối thiểu gồm: `timestamp`, `temperature`, `ph`, `distance`, `turbidity`.
- Tạo thống kê:
  - trung bình / min / max trong khoảng thời gian
  - trend theo giờ / ngày
- Cảnh báo Telegram khi:
  - `temperature` quá cao hoặc quá thấp
  - `ph` ngoài ngưỡng an toàn
  - `distance` quá thấp (mực nước thấp)
  - `turbidity` quá xấu

## Chi tiết đề xuất module và file

### `mqtt/mqtt.service.ts`
- Kết nối HiveMQ
- Subscribe topic
- Publish command
- Emit event nội bộ cho `TelemetryService` và `DevicesService`

### `telemetry/telemetry.service.ts`
- Nhận message từ MQTT
- Lưu trữ và cập nhật dữ liệu
- Phát WebSocket cho clients
- Kiểm tra ngưỡng và gọi Telegram alert

### `devices/devices.service.ts`
- Xử lý lệnh bật/tắt
- Publish MQTT command
- Cập nhật trạng thái từ topic state

### `telegram/telegram.service.ts`
- Khởi tạo bot Telegraf
- Đăng ký command handler
- Gọi `DevicesService` và `TelemetryService`
- Gửi alert khi cần

### `app.gateway.ts`
- WebSocket gateway
- Phát events realtime cho UI

### `app.controller.ts`
- REST endpoints cho frontend

## Luồng dữ liệu chính

1. ESP32 phát `telemetry` lên HiveMQ.
2. NestJS nhận message MQTT và đưa vào `TelemetryService`.
3. `TelemetryService` gửi dữ liệu realtime qua WebSocket và lưu lại.
4. Dashboard frontend nhận update và vẽ biểu đồ.
5. Người dùng bấm nút hoặc Telegram bot gửi lệnh.
6. NestJS publish lệnh lên topic `aquarium/tank1/command/pump` hoặc `aquarium/tank1/command/aerator`.
7. ESP32 nhận lệnh, điều khiển relay và publish `state/devices`.
8. NestJS cập nhật trạng thái thiết bị và phản hồi frontend / Telegram.

## An toàn và cấu hình

- Không commit token/credentials vào repo.
- Sử dụng `.env` hoặc secrets cho:
  - `MQTT_HOST`
  - `MQTT_PORT`
  - `MQTT_USER`
  - `MQTT_PASS`
  - `TELEGRAM_BOT_TOKEN`
- Dùng MQTT qua TLS (`mqtts://`) với HiveMQ Cloud.
- Xác thực đầu vào khi bot nhận lệnh.

## Gợi ý cho AI khi triển khai

- Bước đầu, build một NestJS app nhỏ có `MqttService` kết nối HiveMQ.
- Tạo cấu trúc module rõ ràng: `mqtt`, `telemetry`, `devices`, `telegram`, `app`.
- Triển khai trước phần nhận telemetry và publish trạng thái.
- Sau đó thêm Telegram bot và command.
- Cuối cùng là REST / WebSocket cho dashboard.

## Ghi chú đặc thù cho dự án của bạn

- ESP32 hiện tại sử dụng topic `aquarium/tank1/*`.
- Dữ liệu telemetry hiện có: `temperature`, `ph`, `distance`, `turbidity`.
- Command hiện có: `pump`, `aerator`.
- Cần bổ sung hoặc mở rộng sau nếu muốn điều khiển thêm `light` và `feeder`.
- Có thể dùng `aquarium/tank1/state/devices` để đồng bộ trạng thái thiết bị giữa ESP32 và backend.
