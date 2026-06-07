export interface MqttMessage {
  topic: string;
  payload: unknown;
  raw: string;
  receivedAt: string;
}
