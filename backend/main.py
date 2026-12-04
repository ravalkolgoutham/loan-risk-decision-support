import os
import sys
import joblib
import pandas as pd
import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from cachetools import cached, TTLCache
from typing import Optional

<<<<<<< HEAD
BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

import db
from borrower_routes import (
    borrower_router,
    KNOWN_STATES,
    STATE_COL_PREFIX,
    normalize_state,
    normalize_occupation,
    derive_risk_level,
    register_hooks,
)

app = FastAPI(title="Loan Decision Support API", version="1.1")

=======

app = FastAPI(
    title="Loan Eligibility & Repayment Risk API",
    description="Two-Stage Decision Support System for Loan Officers with Cost Optimization & Fairness Auditing.",
    version="1.0.0"
)

>>>>>>> c30250626d2ffff6189f8d0970226ed11a487c58
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

<<<<<<< HEAD

@app.middleware("http")
async def disable_static_cache(request, call_next):
    response = await call_next(request)
    if request.url.path in ("/", "/styles.css", "/app.js", "/style.css", "/script.js") or request.url.path.startswith("/static/"):
        response.headers["Cache-Control"] = "no-store, must-revalidate"
    return response
=======
api_cache = TTLCache(maxsize=128, ttl=600)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODELS_DIR = os.path.join(BASE_DIR, "..", "models")
model_s1 = joblib.load(os.path.join(MODELS_DIR, "stage1_approval_model.joblib"))
scaler_s1 = joblib.load(os.path.join(MODELS_DIR, "stage1_scaler.joblib"))
features_s1 = joblib.load(os.path.join(MODELS_DIR, "stage1_features.joblib"))
>>>>>>> c30250626d2ffff6189f8d0970226ed11a487c58

PROJECT_ROOT = os.path.dirname(BACKEND_DIR)
MODELS_DIR = os.path.join(PROJECT_ROOT, "models")
FRONTEND_DIR = os.path.join(PROJECT_ROOT, "frontend")

app.mount("/static", StaticFiles(directory=FRONTEND_DIR), name="static")

m1_model = joblib.load(os.path.join(MODELS_DIR, "stage1_approval_model.joblib"))
m1_scaler = joblib.load(os.path.join(MODELS_DIR, "stage1_scaler.joblib"))
m1_features = joblib.load(os.path.join(MODELS_DIR, "stage1_features.joblib"))
m1_test_data = joblib.load(os.path.join(MODELS_DIR, "stage1_test_data.joblib"))

try:
    m2_model = joblib.load(os.path.join(MODELS_DIR, "stage2_repayment_model.joblib"))
    m2_scaler = joblib.load(os.path.join(MODELS_DIR, "stage2_scaler.joblib"))
    m2_features = joblib.load(os.path.join(MODELS_DIR, "stage2_features.joblib"))
    m2_test_data = joblib.load(os.path.join(MODELS_DIR, "stage2_test_data.joblib"))
except Exception as e:
    print("Stage 2 model could not be loaded, using fallback:", e)
    m2_model = None
    m2_scaler = None
    m2_features = None
    try:
        m2_test_data = joblib.load(os.path.join(MODELS_DIR, "stage2_test_data.joblib"))
    except Exception:
        m2_test_data = None

try:
    m2_pricing_ridge = joblib.load(os.path.join(MODELS_DIR, "stage2_pricing_ridge_model.joblib"))
except Exception:
    m2_pricing_ridge = None

calc_cache = TTLCache(maxsize=100, ttl=300)


<<<<<<< HEAD
class Stage1Request(BaseModel):
    loan_amnt: float = Field(..., gt=0, le=100000)
    fico_range_low: float = Field(..., ge=300, le=850)
    dti: float = Field(..., ge=0, le=100)
    emp_length: float = Field(..., ge=0, le=50)
    addr_state: str = "OTHER"


class Stage2Request(BaseModel):
    loan_amnt: float = Field(..., gt=0, le=100000)
    fico: Optional[float] = Field(default=None, ge=300, le=850)
    fico_range_low: Optional[float] = Field(default=None, ge=300, le=850)
    dti: float = Field(..., ge=0, le=100)
    emp_length: float = Field(..., ge=0, le=50)
    addr_state: Optional[str] = "CA"
    occupation_category: Optional[str] = "Other"
    term: int = 36
    int_rate: float = 12.5
    installment: float = 400.0
    grade: str = "B"
    home_ownership: str = "RENT"
    annual_inc: float = Field(default=65000.0, gt=0)
    verification_status: str = "Verified"
    purpose: str = "debt_consolidation"
    open_acc: float = 10.0
    revol_bal: float = Field(default=12000.0, ge=0)
    revol_util: float = 45.0


class PredictLoanRequest(BaseModel):
    loan_amnt: float = Field(..., gt=0, le=100000)
    fico: Optional[float] = Field(default=None, ge=300, le=850)
    fico_range_low: Optional[float] = Field(default=None, ge=300, le=850)
    dti: float = Field(..., ge=0, le=100)
    emp_length: float = Field(..., ge=0, le=50)
    addr_state: str = "OTHER"
    occupation_category: Optional[str] = "Other"
    term: int = 36
    int_rate: float = 12.5
    installment: float = 400.0
    grade: str = "B"
    home_ownership: str = "RENT"
    annual_inc: float = Field(default=65000.0, gt=0)
    verification_status: str = "Verified"
    purpose: str = "debt_consolidation"
    open_acc: float = 10.0
    revol_bal: float = Field(default=12000.0, ge=0)
    revol_util: float = 45.0


def _suggest_rate(fico_val: float) -> Optional[float]:
    if m2_pricing_ridge is None:
        return None
    try:
        rate = float(m2_pricing_ridge.predict([[fico_val]])[0])
        return round(max(4.0, min(36.0, rate)), 2)
    except Exception:
        return None


def predict_loan_internal(
    loan_amnt: float,
    fico: float,
    dti: float,
    emp_length: float,
    addr_state: str,
    occupation_category: str = "Other",
    term: int = 36,
    int_rate: float = 12.5,
    installment: float = 400.0,
    grade: str = "B",
    home_ownership: str = "RENT",
    annual_inc: float = 65000.0,
    verification_status: str = "Verified",
    purpose: str = "debt_consolidation",
    open_acc: float = 10.0,
    revol_bal: float = 12000.0,
    revol_util: float = 45.0,
):
    s1 = predict_eligibility(
        Stage1Request(
            loan_amnt=loan_amnt,
            fico_range_low=fico,
            dti=dti,
            emp_length=emp_length,
            addr_state=addr_state,
        )
    )
    s2 = predict_repayment_risk(
        Stage2Request(
            loan_amnt=loan_amnt,
            fico=fico,
            dti=dti,
            emp_length=emp_length,
            addr_state=addr_state,
            occupation_category=occupation_category,
            term=term,
            int_rate=int_rate,
            installment=installment,
            grade=grade,
            home_ownership=home_ownership,
            annual_inc=annual_inc,
            verification_status=verification_status,
            purpose=purpose,
            open_acc=open_acc,
            revol_bal=revol_bal,
            revol_util=revol_util,
        )
    )
    eligible = bool(s1["eligible"])
    prob = float(s2["default_probability"])
    risk_level = derive_risk_level(prob)
    status = "Rejected" if not eligible else ("Review" if prob >= 0.35 else "Approved")
    return {
        "eligible": eligible,
        "approval_probability": s1["approval_probability"],
        "decision": s1["decision"],
        "default_probability": prob,
        "risk_assessment": s2["risk_assessment"],
        "risk_level": risk_level,
        "status": status,
        "suggested_int_rate": s2.get("suggested_int_rate"),
        "stage2_status": s2["status"],
    }


def extract_model_drivers():
    if m2_model is not None and m2_features is not None and hasattr(m2_model, "coef_"):
        coefs = m2_model.coef_[0]
        pairs = [
            {"feature": str(feat), "coefficient": round(float(val), 4), "direction": "increases_risk" if val > 0 else "reduces_risk"}
            for feat, val in zip(m2_features, coefs)
            if abs(float(val)) > 1e-6
        ]
        pairs.sort(key=lambda x: abs(x["coefficient"]), reverse=True)
        return {
            "available": True,
            "scope": "Global Stage 2 L1 Logistic Regression coefficients (not per-borrower)",
            "drivers": pairs[:12],
        }

    # Honest response when Stage 2 model binary is not pulled from Git LFS.
    s1_importances = []
    if hasattr(m1_model, "feature_importances_"):
        pairs = [
            {"feature": str(feat), "importance": round(float(imp), 4)}
            for feat, imp in zip(m1_features, m1_model.feature_importances_)
        ]
        pairs.sort(key=lambda x: x["importance"], reverse=True)
        s1_importances = pairs[:8]

    return {
        "available": False,
        "scope": "Global model behavior (not per-borrower)",
        "reason": "Stage 2 detailed driver weights are unavailable in this local bundle; displaying Stage 1 global feature weights instead.",
        "drivers": [],
        "stage1_global_importances": s1_importances,
    }


register_hooks(predict_loan_internal, extract_model_drivers, _suggest_rate)


@app.get("/")
def serve_frontend():
    return FileResponse(os.path.join(FRONTEND_DIR, "index.html"))


@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "storage": db.get_storage_mode(),
        "stage1_loaded": m1_model is not None,
        "stage2_loaded": m2_model is not None,
    }


@app.get("/api/status")
def get_status(retry: bool = False):
    mode = db.get_storage_mode(retry=retry)
    return {
        "status": "ok",
        "storage": mode,
        "mysql_connected": mode == "mysql",
        "mysql_error": db.get_mysql_error() if mode != "mysql" else "",
        "stage2_loaded": m2_model is not None,
    }


@app.post("/predict")
def predict_combined(data: PredictLoanRequest):
    fico_val = data.fico_range_low if data.fico_range_low is not None else (data.fico if data.fico is not None else 680.0)
    return predict_loan_internal(
        loan_amnt=data.loan_amnt,
        fico=fico_val,
        dti=data.dti,
        emp_length=data.emp_length,
        addr_state=data.addr_state,
        occupation_category=normalize_occupation(data.occupation_category),
        term=data.term,
        int_rate=data.int_rate,
        installment=data.installment,
        grade=data.grade,
        home_ownership=data.home_ownership,
        annual_inc=data.annual_inc,
        verification_status=data.verification_status,
        purpose=data.purpose,
        open_acc=data.open_acc,
        revol_bal=data.revol_bal,
        revol_util=data.revol_util,
    )


@app.post("/api/predict/stage1")
def predict_eligibility(data: Stage1Request):
    try:
        df = pd.DataFrame([data.model_dump()])
        df["dti_to_fico"] = df["dti"] / (df["fico_range_low"] + 1)

        # Normalize unlisted states explicitly to OTHER; CA remains dropped reference.
        df["addr_state_grouped"] = normalize_state(data.addr_state)
        df = df.drop(columns=["addr_state"])

        df_encoded = pd.get_dummies(df, columns=["addr_state_grouped"])
        df_encoded = df_encoded.reindex(columns=m1_features, fill_value=0)

        X_scaled = m1_scaler.transform(df_encoded)
        prob = float(m1_model.predict_proba(X_scaled)[0][1])
        is_eligible = prob >= 0.5

        return {
            "status": "success",
            "eligible": is_eligible,
            "approval_probability": round(prob, 4),
            "decision": "Approved" if is_eligible else "Rejected",
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/api/predict/stage2")
def predict_repayment_risk(data: Stage2Request):
    try:
        fico_val = data.fico_range_low if data.fico_range_low is not None else (data.fico if data.fico is not None else 680.0)
        suggested_rate = _suggest_rate(fico_val)

        if m2_model is None:
            prob = max(0.05, min(0.95, (750 - fico_val) / 400 + data.dti / 150))
            return {
                "status": "fallback",
                "default_probability": round(float(prob), 4),
                "risk_assessment": "High Risk (Default)" if prob >= 0.5 else "Low Risk (Will Pay)",
                "suggested_int_rate": suggested_rate,
            }

        payload = data.model_dump()
        payload["fico_range_low"] = fico_val
        payload["occupation_category"] = normalize_occupation(data.occupation_category)
        payload.pop("fico", None)
        payload.pop("addr_state", None)

        df = pd.DataFrame([payload])
        df["loan_to_income"] = df["loan_amnt"] / (df["annual_inc"] + 1)
        df["installment_to_monthly_inc"] = df["installment"] / ((df["annual_inc"] / 12.0) + 1)

        df_encoded = pd.get_dummies(
            df,
            columns=["grade", "home_ownership", "verification_status", "purpose", "occupation_category"],
        )
        df_encoded = df_encoded.reindex(columns=m2_features, fill_value=0)

        X_scaled = m2_scaler.transform(df_encoded)
        prob = float(m2_model.predict_proba(X_scaled)[0][1])

        return {
            "status": "success",
            "default_probability": round(prob, 4),
            "risk_assessment": "High Risk (Default)" if prob >= 0.5 else "Low Risk (Will Pay)",
            "suggested_int_rate": suggested_rate,
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/api/optimize-threshold")
@app.post("/optimize-threshold")
@cached(cache=calc_cache)
def optimize_cost_matrix(cost_false_approval: float = 5.0, cost_false_rejection: float = 1.0):
    X_test = m1_test_data["X_test_scaled"]
    y_test = m1_test_data["y_test"]
    probs = m1_model.predict_proba(X_test)[:, 1]

    best_threshold = 0.5
    min_cost = float("inf")
    cost_curve = []

    for t in np.arange(0.05, 0.96, 0.05):
        preds = (probs >= t).astype(int)
        fp = np.sum((preds == 1) & (y_test == 0))
        fn = np.sum((preds == 0) & (y_test == 1))
        total_cost = (fp * cost_false_approval) + (fn * cost_false_rejection)
        cost_curve.append({"threshold": round(float(t), 2), "total_cost": float(total_cost)})

        if total_cost < min_cost:
            min_cost = total_cost
            best_threshold = float(t)

    return {
        "optimal_threshold": round(best_threshold, 2),
        "minimum_portfolio_cost": float(min_cost),
        "cost_curve": cost_curve,
    }


@app.get("/api/fairness-audit")
@app.get("/fairness-audit/{group_by}")
@cached(cache=calc_cache)
def subgroup_fairness_audit(group_by: str = "home_ownership"):
    if m2_test_data is None:
        return {"status": "fallback", "group_by": group_by, "fairness_audit_by_housing": []}

    groups = m2_test_data["groups"]
    if group_by not in groups.columns:
        raise HTTPException(status_code=422, detail=f"Unsupported group_by column: {group_by}")

    results = groups.copy()
    if m2_model is not None:
        X_test = m2_test_data["X_test_scaled"]
        y_test = m2_test_data["y_test"]
        results["actual_risk"] = y_test
        results["predicted_risk"] = m2_model.predict(X_test)
        source_status = "success"
    elif "actual_risk" in results.columns and "predicted_risk" in results.columns:
        source_status = "test_snapshot"
    else:
        return {"status": "fallback", "group_by": group_by, "fairness_audit_by_housing": []}

    audit_report = []
    for grp_val in results[group_by].unique():
        subset = results[results[group_by] == grp_val]
        if len(subset) == 0:
            continue
        actual_good = subset[subset["actual_risk"] == 0]
        fpr = 0 if len(actual_good) == 0 else np.sum(actual_good["predicted_risk"] == 1) / len(actual_good)
        audit_report.append({
            "home_ownership": str(grp_val),
            "group": str(grp_val),
            "total_applicants": len(subset),
            "total_borrowers": len(subset),
            "false_positive_rate": round(float(fpr), 4),
        })

    return {
        "status": source_status,
        "group_by": group_by,
        "fairness_audit_by_housing": audit_report,
    }


app.include_router(borrower_router)
app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
=======
class LoanApplicationRequest(BaseModel):
    loan_amnt: float = Field(..., gt=0, example=15000)
    fico_range_low: float = Field(..., ge=300, le=850, example=710)
    dti: float = Field(..., ge=0, example=16.5)
    emp_length: float = Field(..., ge=0, le=10, example=5.0)
    addr_state: str = Field("CA", example="CA")
    term: int = Field(36, example=36)
    int_rate: float = Field(11.5, gt=0, example=11.5)
    installment: float = Field(495.0, gt=0, example=495.0)
    grade: str = Field("B", example="B")
    home_ownership: str = Field("MORTGAGE", example="MORTGAGE")
    annual_inc: float = Field(85000.0, gt=0, example=85000.0)
    verification_status: str = Field("Verified", example="Verified")
    purpose: str = Field("debt_consolidation", example="debt_consolidation")
    open_acc: float = Field(10.0, ge=0, example=10.0)
    revol_bal: float = Field(12000.0, ge=0, example=12000.0)
    revol_util: float = Field(42.0, ge=0, le=100, example=42.0)
    occupation_category: str = Field("Tech_Engineering", example="Tech_Engineering")
    decision_threshold: float = Field(0.50, ge=0.05, le=0.95, example=0
>>>>>>> c30250626d2ffff6189f8d0970226ed11a487c58
