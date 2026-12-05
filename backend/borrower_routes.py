import csv
import io
import os
import sys
import joblib
from typing import Optional
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, field_validator

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

import db

PROJECT_ROOT = os.path.dirname(BACKEND_DIR)
MODELS_DIR = os.path.join(PROJECT_ROOT, "models")

# Read exact Stage 1 state dummy columns from the saved feature list.
STATE_COL_PREFIX = "addr_state_grouped_"
_s1_features = joblib.load(os.path.join(MODELS_DIR, "stage1_features.joblib"))
_dummy_states = [
    col[len(STATE_COL_PREFIX):]
    for col in _s1_features
    if col.startswith(STATE_COL_PREFIX) and col != f"{STATE_COL_PREFIX}OTHER"
]
# CA is the dropped one-hot reference category in Stage 1.
KNOWN_STATES = sorted(set(_dummy_states + ["CA"]))

CANONICAL_OCCUPATIONS = [
    "Management",
    "Healthcare",
    "Tech_Engineering",
    "Education",
    "Finance_Sales",
    "Owner_SelfEmployed",
    "Operations_Admin",
    "Other",
]

_OCCUPATION_ALIASES = {
    "management": "Management",
    "healthcare": "Healthcare",
    "nurse": "Healthcare",
    "doctor": "Healthcare",
    "tech_engineering": "Tech_Engineering",
    "engineer": "Tech_Engineering",
    "developer": "Tech_Engineering",
    "education": "Education",
    "teacher": "Education",
    "professor": "Education",
    "finance_sales": "Finance_Sales",
    "finance": "Finance_Sales",
    "sales": "Finance_Sales",
    "owner_selfemployed": "Owner_SelfEmployed",
    "shop owner": "Owner_SelfEmployed",
    "farmer": "Owner_SelfEmployed",
    "owner": "Owner_SelfEmployed",
    "operations_admin": "Operations_Admin",
    "driver": "Operations_Admin",
    "admin": "Operations_Admin",
    "other": "Other",
}

# Optional prediction hook registered by main.py so POST /api/borrowers can auto-score.
_predict_fn = None
# Optional model-drivers hook registered by main.py.
_drivers_fn = None
# Optional Ridge interest-rate suggestion hook registered by main.py.
_rate_fn = None


def register_hooks(predict_fn, drivers_fn, rate_fn=None):
    global _predict_fn, _drivers_fn, _rate_fn
    _predict_fn = predict_fn
    _drivers_fn = drivers_fn
    _rate_fn = rate_fn


def _attach_suggested_rate(row):
    if row is not None and _rate_fn is not None:
        row["suggested_rate"] = _rate_fn(float(row.get("fico", 680)))
    return row


def normalize_state(addr_state: Optional[str]) -> str:
    if not addr_state:
        return "OTHER"
    cleaned = str(addr_state).strip().upper()
    return cleaned if cleaned in KNOWN_STATES else "OTHER"


def normalize_occupation(occupation: Optional[str]) -> str:
    if not occupation:
        return "Other"
    key = str(occupation).strip().lower()
    return _OCCUPATION_ALIASES.get(key, "Other")


def derive_risk_level(default_prob: float) -> str:
    if default_prob < 0.48:
        return "Low"
    if default_prob < 0.56:
        return "Medium"
    return "High"


class BorrowerSchema(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    phone: Optional[str] = Field(default="", max_length=40)
    occupation: str = Field(..., min_length=1, max_length=80)
    loan_amnt: int = Field(..., ge=500, le=100000)
    fico: int = Field(..., ge=300, le=850)
    dti: float = Field(..., ge=0.0, le=100.0)
    emp_length: int = Field(..., ge=0, le=50)
    state: str = Field(..., min_length=2, max_length=20)
    eligible: Optional[bool] = None
    default_prob: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    risk_level: Optional[str] = None
    status: Optional[str] = None
    annual_inc: Optional[float] = Field(default=65000.0, gt=0)
    grade: Optional[str] = "B"
    home_ownership: Optional[str] = "RENT"
    purpose: Optional[str] = "debt_consolidation"
    revol_bal: Optional[float] = Field(default=12000.0, ge=0)

    @field_validator("name")
    @classmethod
    def name_not_blank(cls, v: str) -> str:
        stripped = v.strip()
        if not stripped:
            raise ValueError("Borrower name must not be blank")
        return stripped


class ReviewNoteCreate(BaseModel):
    note_text: str = Field(..., min_length=1, max_length=500)

    @field_validator("note_text")
    @classmethod
    def note_not_blank(cls, v: str) -> str:
        stripped = v.strip()
        if not stripped:
            raise ValueError("note_text must not be blank")
        return stripped


borrower_router = APIRouter(prefix="/api", tags=["borrowers"])


@borrower_router.get("/occupations")
def list_occupations():
    return {
        "occupations": CANONICAL_OCCUPATIONS,
        "ui_labels": [
            "Teacher",
            "Engineer",
            "Shop Owner",
            "Driver",
            "Nurse",
            "Farmer",
            "Management",
            "Finance_Sales",
        ],
    }


@borrower_router.get("/borrowers")
def list_borrowers(occupation: Optional[str] = Query(default=None)):
    rows = db.get_all_borrowers(occupation=occupation)
    return [_attach_suggested_rate(r) for r in rows]


@borrower_router.get("/borrowers/export")
def export_borrowers_csv(occupation: Optional[str] = Query(default=None)):
    rows = [_attach_suggested_rate(r) for r in db.get_all_borrowers(occupation=occupation)]
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "id", "name", "phone", "occupation", "state", "loan_amnt", "fico",
        "dti", "emp_length", "eligible", "default_prob", "risk_level",
        "status", "suggested_rate", "created_at",
    ])
    for r in rows:
        writer.writerow([
            r.get("id"), r.get("name"), r.get("phone"), r.get("occupation"),
            r.get("state"), r.get("loan_amnt"), r.get("fico"), r.get("dti"),
            r.get("emp_length"), r.get("eligible"), r.get("default_prob"),
            r.get("risk_level"), r.get("status"), r.get("suggested_rate"),
            r.get("created_at"),
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=borrowers_export.csv"},
    )


@borrower_router.get("/borrowers/{bid}")
def get_borrower(bid: int):
    row = db.get_borrower_by_id(bid)
    if not row:
        raise HTTPException(status_code=404, detail="Borrower not found")
    return _attach_suggested_rate(row)


_UI_OCCUPATION_LABELS = {
    "Teacher", "Engineer", "Shop Owner", "Driver", "Nurse", "Farmer"
}


def _format_ui_occupation(occupation: Optional[str]) -> str:
    if not occupation:
        return "Other"
    occ_label = str(occupation).strip()
    return occ_label if occ_label in _UI_OCCUPATION_LABELS else normalize_occupation(occ_label)


@borrower_router.post("/borrowers")
def create_borrower(b: BorrowerSchema):
    # Normalize state & occupation; name and phone are never sent to ML models.
    b.state = normalize_state(b.state)
    occ_label = b.occupation.strip()
    b.occupation = _format_ui_occupation(occ_label)

    if b.eligible is None or b.default_prob is None or b.risk_level is None or b.status is None:
        if _predict_fn is None:
            raise HTTPException(status_code=500, detail="Prediction engine unavailable")
        pred = _predict_fn(
            loan_amnt=float(b.loan_amnt),
            fico=float(b.fico),
            dti=float(b.dti),
            emp_length=float(b.emp_length),
            addr_state=b.state,
            occupation_category=normalize_occupation(occ_label),
            annual_inc=float(b.annual_inc or 65000.0),
            grade=b.grade or "B",
            home_ownership=b.home_ownership or "RENT",
            purpose=b.purpose or "debt_consolidation",
            revol_bal=float(b.revol_bal if b.revol_bal is not None else 12000.0),
        )
        b.eligible = pred["eligible"]
        b.default_prob = pred["default_probability"]
        b.risk_level = pred["risk_level"]
        b.status = pred["status"]

    return _attach_suggested_rate(db.insert_borrower(b))


@borrower_router.put("/borrowers/{bid}")
def edit_borrower(bid: int, b: BorrowerSchema):
    b.state = normalize_state(b.state)
    b.occupation = _format_ui_occupation(b.occupation)
    if b.eligible is None:
        b.eligible = True
    if b.default_prob is None:
        b.default_prob = 0.25
    if b.risk_level is None:
        b.risk_level = derive_risk_level(float(b.default_prob))
    if b.status is None:
        b.status = "Rejected" if not b.eligible else ("Review" if b.default_prob >= 0.48 else "Approved")

    row = db.update_borrower(bid, b)
    if not row:
        raise HTTPException(status_code=404, detail="Borrower not found")
    return _attach_suggested_rate(row)


@borrower_router.delete("/borrowers/{bid}", status_code=204)
def remove_borrower(bid: int):
    existing = db.get_borrower_by_id(bid)
    if not existing:
        raise HTTPException(status_code=404, detail="Borrower not found")
    db.delete_borrower(bid)


@borrower_router.get("/borrowers/{bid}/notes")
def list_borrower_notes(bid: int):
    if not db.get_borrower_by_id(bid):
        raise HTTPException(status_code=404, detail="Borrower not found")
    return {"borrower_id": bid, "notes": db.get_notes_for_borrower(bid)}


@borrower_router.post("/borrowers/{bid}/notes")
def add_borrower_note(bid: int, payload: ReviewNoteCreate):
    if not db.get_borrower_by_id(bid):
        raise HTTPException(status_code=404, detail="Borrower not found")
    return db.insert_note_for_borrower(bid, payload.note_text)


@borrower_router.get("/dashboard-summary")
def dashboard_summary():
    rows = db.get_all_borrowers()
    total = len(rows)
    approved = sum(1 for r in rows if r["status"] == "Approved")
    review = sum(1 for r in rows if r["status"] == "Review")
    rejected = sum(1 for r in rows if r["status"] == "Rejected")
    high_risk_count = sum(1 for r in rows if r["risk_level"] == "High")
    total_loan_volume = sum(int(r.get("loan_amnt", 0)) for r in rows)
    approved_loan_volume = sum(int(r.get("loan_amnt", 0)) for r in rows if r["status"] == "Approved")
    avg_default_prob = round(sum(float(r["default_prob"]) for r in rows) / total, 4) if total else 0.0

    by_occupation = {}
    for r in rows:
        occ = r["occupation"]
        by_occupation[occ] = by_occupation.get(occ, 0) + 1

    return {
        "total": total,
        "approved": approved,
        "review": review,
        "rejected": rejected,
        "avg_default_prob": avg_default_prob,
        "high_risk_count": high_risk_count,
        "total_loan_volume": total_loan_volume,
        "approved_loan_volume": approved_loan_volume,
        "by_occupation": by_occupation,
        "storage": db.get_storage_mode(),
    }


@borrower_router.get("/model-drivers")
def get_model_drivers():
    if _drivers_fn is None:
        return {"available": False, "scope": "global", "drivers": []}
    return _drivers_fn()
