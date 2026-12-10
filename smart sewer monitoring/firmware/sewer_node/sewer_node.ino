#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>

#include "secrets.h"

#define TRIG   D5
#define ECHO   D6
#define TILT   D7
#define BUZZER D8

// Calibrate for your drain: distance from sensor to drain bottom (cm)
#define MAX_DEPTH_CM 100.0

long getDistanceCm() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  long duration = pulseIn(ECHO, HIGH, 30000);
  if (duration == 0) return -1;
  return duration * 0.034 / 2;
}

float distanceToPercent(long distCm) {
  if (distCm < 0) return -1;
  float percent = (1.0 - (distCm / MAX_DEPTH_CM)) * 100.0;
  if (percent < 0) percent = 0;
  if (percent > 100) percent = 100;
  return percent;
}

void setup() {
  Serial.begin(115200);
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pinMode(TILT, INPUT_PULLUP);
  pinMode(BUZZER, OUTPUT);

  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Connecting WiFi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(400);
    Serial.print(".");
  }
  Serial.println("\nConnected: " + WiFi.localIP().toString());
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    delay(1000);
    return;
  }

  WiFiClient client;
  HTTPClient http;

  // Calibrate gas sensor readings for the sensor hardware in use.
  int mq7 = analogRead(A0);
  delay(80);
  int mq135 = analogRead(A0);
  long distanceCm = getDistanceCm();
  float water = distanceToPercent(distanceCm);
  int tilt = digitalRead(TILT) == LOW ? 1 : 0;

  int safety = 100;
  if (mq7 > 600) safety -= 25;
  if (mq135 > 600) safety -= 25;
  if (water > 85) safety -= 25;
  if (water > 95) safety -= 15;
  if (tilt == 1) safety -= 10;
  if (safety < 0) safety = 0;

  digitalWrite(BUZZER, safety < 50 ? HIGH : LOW);

  String payload = "{";
  payload += "\"node_id\":\"" + String(NODE_ID) + "\",";
  payload += "\"mq7\":" + String(mq7) + ",";
  payload += "\"mq135\":" + String(mq135) + ",";
  payload += "\"water_level\":" + String(water, 1) + ",";
  payload += "\"tilt\":" + String(tilt) + ",";
  payload += "\"safety_score\":" + String(safety);
  payload += "}";

  Serial.println(payload);

  http.begin(client, SERVER_URL);
  http.addHeader("Content-Type", "application/json");
  int code = http.POST(payload);
  Serial.println("HTTP " + String(code));
  http.end();

  delay(3000);
}
