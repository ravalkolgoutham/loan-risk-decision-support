"""Seed 8 realistic borrower records once when the database is empty."""
import os
import sys

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

import db
from borrower_routes import BorrowerSchema, normalize_occupation, normalize_state
from main import predict_loan_internal

SEED_DATA = [
    {"name": "Priya Sharma", "phone": "555-0142", "occupation": "Engineer", "loan_amnt": 14000, "fico": 745, "dti": 14.5, "emp_length": 6, "state": "CA"},
    {"name": "Marcus Vance", "phone": "555-0188", "occupation": "Shop Owner", "loan_amnt": 24000, "fico": 665, "dti": 29.0, "emp_length": 4, "state": "TX"},
    {"name": "Elena Rostova", "phone": "555-0194", "occupation": "Nurse", "loan_amnt": 10000, "fico": 720, "dti": 18.0, "emp_length": 5, "state": "NY"},
    {"name": "Devon Brooks", "phone": "555-0117", "occupation": "Driver", "loan_amnt": 28000, "fico": 605, "dti": 38.5, "emp_length": 1, "state": "FL"},
    {"name": "Hannah Kim", "phone": "555-0163", "occupation": "Teacher", "loan_amnt": 12000, "fico": 705, "dti": 21.0, "emp_length": 7, "state": "WA"},
    {"name": "Carlos Mendez", "phone": "555-0175", "occupation": "Farmer", "loan_amnt": 32000, "fico": 640, "dti": 33.0, "emp_length": 3, "state": "IL"},
    {"name": "Nadia Okafor", "phone": "555-0129", "occupation": "Management", "loan_amnt": 18000, "fico": 760, "dti": 12.0, "emp_length": 8, "state": "NJ"},
    {"name": "Trevor Reid", "phone": "555-0151", "occupation": "Finance_Sales", "loan_amnt": 35000, "fico": 595, "dti": 42.0, "emp_length": 1, "state": "OH"},
]


def seed_once():
    existing = db.get_all_borrowers()
    if len(existing) > 0:
        print(f"Skipping seed: {len(existing)} borrower(s) already present ({db.get_storage_mode()}).")
        return 0

    inserted = 0
    for item in SEED_DATA:
        # Score using only model features (name and phone are excluded).
        pred = predict_loan_internal(
            loan_amnt=float(item["loan_amnt"]),
            fico=float(item["fico"]),
            dti=float(item["dti"]),
            emp_length=float(item["emp_length"]),
            addr_state=normalize_state(item["state"]),
            occupation_category=normalize_occupation(item["occupation"]),
        )
        schema = BorrowerSchema(
            name=item["name"],
            phone=item["phone"],
            occupation=item["occupation"],
            loan_amnt=item["loan_amnt"],
            fico=item["fico"],
            dti=item["dti"],
            emp_length=item["emp_length"],
            state=normalize_state(item["state"]),
            eligible=pred["eligible"],
            default_prob=pred["default_probability"],
            risk_level=pred["risk_level"],
            status=pred["status"],
        )
        db.insert_borrower(schema)
        inserted += 1

    print(f"Seeded {inserted} borrowers into {db.get_storage_mode()}.")
    return inserted


if __name__ == "__main__":
    seed_once()
