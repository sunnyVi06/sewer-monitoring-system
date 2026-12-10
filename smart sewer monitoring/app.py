import csv
import io
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta

from flask import Flask, jsonify, render_template, request, send_file, session
from flask_cors import CORS
from werkzeug.security import check_password_hash, generate_password_hash

try:
    import config as CFG
except ImportError:
    CFG = None


def _cfg(name, default):
    return getattr(CFG, name, default) if CFG else default


ADMIN_USERNAME = _cfg(
    "ADMIN_USERNAME", os.environ.get("ADMIN_USERNAME", "admin")
)
ADMIN_PASSWORD = _cfg(
    "ADMIN_PASSWORD", os.environ.get("ADMIN_PASSWORD", "admin123")
)
ADMIN_PASSWORD_HASH = generate_password_hash(ADMIN_PASSWORD)

THRESHOLDS = _cfg(
    "THRESHOLDS",
    {
        "mq4_warn": 500,
        "mq4_danger": 2000,
        "mq7_warn": 30,
        "mq7_danger": 100,
        "mq135_warn": 5,
        "mq135_danger": 20,
        "water_warn": 70,
        "water_danger": 90,
    },
)

DBFILE = _cfg("DBFILE", os.environ.get("DBFILE", "sewer.db"))
SECRET_KEY = _cfg("SECRET_KEY", os.environ.get("SECRET_KEY")) or os.urandom(24)

app = Flask(__name__, static_folder="static", static_url_path="/static")
app.secret_key = SECRET_KEY
CORS(app, supports_credentials=True)


@contextmanager
def get_conn():
    conn = sqlite3.connect(DBFILE)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()


def now_iso():
    return datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")


def init_db():
    with get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS data (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                node_id TEXT,
                mq4 REAL DEFAULT 0,
                mq7 REAL DEFAULT 0,
                mq135 REAL DEFAULT 0,
                water_level REAL DEFAULT 0,
                health_score INTEGER DEFAULT 100,
                created_at TEXT
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                node_id TEXT,
                type TEXT,
                message TEXT,
                severity TEXT,
                acknowledged INTEGER DEFAULT 0,
                resolved_at TEXT,
                created_at TEXT
            )
            """
        )


init_db()


def _existing(cur, node, alert_type):
    return cur.execute(
        """
        SELECT id FROM alerts
        WHERE node_id = ? AND type = ? AND resolved_at IS NULL
        """,
        (node, alert_type),
    ).fetchone()


def check_sensor_failures(node_id, mq4, mq7, mq135, water):
    sensors = [
        ("sensor_failure_mq4", mq4, "CH₄ sensor failure"),
        ("sensor_failure_mq7", mq7, "CO sensor failure"),
        ("sensor_failure_mq135", mq135, "H₂S sensor failure"),
        ("sensor_failure_water", water, "Water-level sensor failure"),
    ]

    with get_conn() as conn:
        cur = conn.cursor()
        for alert_type, value, message in sensors:
            if value == -1:
                if not _existing(cur, node_id, alert_type):
                    cur.execute(
                        """
                        INSERT INTO alerts (node_id, type, message, severity, created_at)
                        VALUES (?, ?, ?, 'danger', ?)
                        """,
                        (node_id, alert_type, message, now_iso()),
                    )
            else:
                cur.execute(
                    """
                    UPDATE alerts SET resolved_at = ?
                    WHERE node_id = ? AND type = ? AND resolved_at IS NULL
                    """,
                    (now_iso(), node_id, alert_type),
                )


def check_threshold_alerts(node_id, mq4, mq7, mq135, water, score):
    checks = [
        ("high_mq4", mq4, THRESHOLDS["mq4_warn"], THRESHOLDS["mq4_danger"], "CH₄", "ppm"),
        ("high_mq7", mq7, THRESHOLDS["mq7_warn"], THRESHOLDS["mq7_danger"], "CO", "ppm"),
        ("high_mq135", mq135, THRESHOLDS["mq135_warn"], THRESHOLDS["mq135_danger"], "H₂S", "ppm"),
        ("high_water", water, THRESHOLDS["water_warn"], THRESHOLDS["water_danger"], "Water", "%"),
    ]
    alerts = []
    for alert_type, value, warn, danger, label, unit in checks:
        if value == -1:
            continue
        if value >= danger:
            alerts.append(
                (alert_type, f"{label} dangerous: {value:.1f} {unit}", "danger")
            )
        elif value >= warn:
            alerts.append(
                (alert_type, f"{label} high: {value:.1f} {unit}", "warning")
            )

    if score < 50:
        alerts.append(("low_safety", f"Safety score critical: {score}", "danger"))
    elif score < 70:
        alerts.append(("low_safety", f"Safety score warning: {score}", "warning"))

    if not alerts:
        return

    with get_conn() as conn:
        cur = conn.cursor()
        for alert_type, message, severity in alerts:
            if not _existing(cur, node_id, alert_type):
                cur.execute(
                    """
                    INSERT INTO alerts (node_id, type, message, severity, created_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (node_id, alert_type, message, severity, now_iso()),
                )


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/data", methods=["POST"])
def receive_data():
    payload = request.get_json(silent=True)
    if not payload:
        return jsonify({"error": "invalid json"}), 400

    try:
        node_id = payload.get("node_id", "NODE_1")
        mq4 = float(payload.get("mq4", 0))
        mq7 = float(payload.get("mq7", 0))
        mq135 = float(payload.get("mq135", 0))
        water_level = float(payload.get("water_level", 0))
        health_score = int(
            payload.get("health_score", payload.get("safety_score", 100))
        )
    except (TypeError, ValueError):
        return jsonify({"error": "invalid sensor values"}), 400

    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO data
                (node_id, mq4, mq7, mq135, water_level, health_score, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (node_id, mq4, mq7, mq135, water_level, health_score, now_iso()),
        )

    check_sensor_failures(node_id, mq4, mq7, mq135, water_level)
    check_threshold_alerts(
        node_id, mq4, mq7, mq135, water_level, health_score
    )
    return jsonify({"status": "ok"})


@app.route("/api/dashboard")
def api_dashboard():
    with get_conn() as conn:
        latest = conn.execute(
            "SELECT * FROM data ORDER BY id DESC LIMIT 1"
        ).fetchone()
        history = conn.execute(
            "SELECT * FROM data ORDER BY id DESC LIMIT 200"
        ).fetchall()
        alerts = conn.execute(
            """
            SELECT * FROM alerts
            WHERE resolved_at IS NULL
            ORDER BY acknowledged ASC, created_at DESC
            LIMIT 50
            """
        ).fetchall()

    return jsonify(
        {
            "latest": dict(latest) if latest else None,
            "history": [dict(row) for row in history],
            "alerts": [
                {
                    "id": alert["id"],
                    "node_id": alert["node_id"],
                    "type": alert["type"],
                    "message": alert["message"],
                    "severity": alert["severity"],
                    "acknowledged": bool(alert["acknowledged"]),
                    "created_at": alert["created_at"],
                }
                for alert in alerts
            ],
            "updatedAt": now_iso(),
        }
    )


@app.route("/api/nodes")
def api_nodes():
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT node_id, MAX(created_at) AS last_seen
            FROM data GROUP BY node_id
            """
        ).fetchall()

    nodes = []
    for row in rows:
        last_seen = row["last_seen"]
        status = "offline"
        if last_seen:
            try:
                last = datetime.strptime(last_seen, "%Y-%m-%d %H:%M:%S")
                if datetime.utcnow() - last < timedelta(minutes=5):
                    status = "active"
            except ValueError:
                pass
        nodes.append(
            {
                "node_id": row["node_id"],
                "last_seen": last_seen,
                "status": status,
                "location": (
                    f"Zone {str(row['node_id'])[-1]}"
                    if row["node_id"]
                    else "Unknown"
                ),
            }
        )
    return jsonify(nodes)


@app.route("/api/alerts/<int:alert_id>/acknowledge", methods=["POST"])
def acknowledge(alert_id):
    if not session.get("logged_in"):
        return jsonify({"error": "unauthorized"}), 401
    with get_conn() as conn:
        conn.execute("UPDATE alerts SET acknowledged = 1 WHERE id = ?", (alert_id,))
    return jsonify({"status": "ok"})


@app.route("/api/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or {}
    if (
        data.get("username") == ADMIN_USERNAME
        and check_password_hash(ADMIN_PASSWORD_HASH, data.get("password", ""))
    ):
        session["logged_in"] = True
        return jsonify({"status": "ok"})
    return jsonify({"error": "invalid credentials"}), 401


@app.route("/api/check-login")
def check_login():
    if session.get("logged_in"):
        return jsonify({"logged_in": True})
    return jsonify({"logged_in": False}), 401


@app.route("/api/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({"status": "ok"})


@app.route("/api/export")
def export_csv():
    if not session.get("logged_in"):
        return jsonify({"error": "unauthorized"}), 401

    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM data ORDER BY id DESC").fetchall()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "id",
            "node_id",
            "created_at",
            "mq4",
            "mq7",
            "mq135",
            "water_level",
            "health_score",
        ]
    )
    for row in rows:
        writer.writerow(
            [
                row["id"],
                row["node_id"],
                row["created_at"],
                row["mq4"],
                row["mq7"],
                row["mq135"],
                row["water_level"],
                row["health_score"],
            ]
        )

    mem = io.BytesIO(output.getvalue().encode())
    mem.seek(0)
    return send_file(
        mem,
        as_attachment=True,
        download_name="sewer_data.csv",
        mimetype="text/csv",
    )


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)
