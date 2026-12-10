# Smart Sewer Monitoring Dashboard

Real-time IoT monitoring for sewer systems — gas (CH₄ / CO / H₂S), water level,
safety score, alerts, and multi-node management.

## Features

- ESP8266 sensor nodes post data via HTTP
- Flask + SQLite backend
- Claymorphism dashboard with Chart.js
- Automatic threshold and sensor-failure alerts
- Session-based admin login for acknowledging alerts and CSV export

## Quick Start

```bash
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
source .venv/bin/activate

pip install -r requirements.txt
```

Copy `config.example.py` to `config.py` and edit the configuration as needed.
On Windows PowerShell:

```powershell
Copy-Item config.example.py config.py
python app.py
```

Open <http://localhost:5000>.

The demo login defaults to `admin` / `admin123`. Set `ADMIN_USERNAME` and
`ADMIN_PASSWORD` environment variables before deployment. Do not use the demo
credentials in production.

## Environment Variables

| Variable | Default | Notes |
|---|---|---|
| `ADMIN_USERNAME` | `admin` | Change for deployment |
| `ADMIN_PASSWORD` | `admin123` | Change for deployment |
| `SECRET_KEY` | Random per run | Set a persistent secret in deployment |
| `DBFILE` | `sewer.db` | SQLite database path |

## Firmware

1. Copy `firmware/sewer_node/secrets.example.h` to `firmware/sewer_node/secrets.h`.
2. Set your Wi-Fi credentials, server URL, and unique node ID in `secrets.h`.
3. Flash `sewer_node.ino` to your ESP8266 board.

`secrets.h` is ignored by Git. Never commit real credentials.
