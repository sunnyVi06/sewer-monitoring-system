"""Copy this file to config.py and adjust values.

config.py is gitignored — safe for private values.
"""
import os

# Admin credentials
ADMIN_USERNAME = os.environ.get("ADMIN_USERNAME", "admin")
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "admin123")  # Change in production

# Flask session secret
SECRET_KEY = os.environ.get("SECRET_KEY")

# Database
DBFILE = os.environ.get("DBFILE", "sewer.db")

# Sensor thresholds
THRESHOLDS = {
    "mq4_warn": 500,
    "mq4_danger": 2000,
    "mq7_warn": 30,
    "mq7_danger": 100,
    "mq135_warn": 5,
    "mq135_danger": 20,
    "water_warn": 70,
    "water_danger": 90,
}
