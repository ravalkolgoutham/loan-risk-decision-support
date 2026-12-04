# Imperial — Loan Officer Workspace

**Two-Stage Loan Eligibility & Repayment Risk Decision Support System** built with **Scikit-Learn**, **FastAPI**, **MySQL**, and **HTML/CSS/Vanilla JavaScript** for a single stakeholder (**Loan Officer / Underwriter**).

---

## Overview

Instead of treating loan underwriting as a single black-box score, this workspace separates credit decisioning into two distinct ML stages plus risk-based pricing and governance tools:

1. **Stage 1 — Historical Loan Eligibility (`approval_status`: `1 = Approved`, `0 = Rejected`)**
   - Model: Tuned `RandomForestClassifier` (`models/stage1_approval_model.joblib`)
   - Features: `loan_amnt`, `fico_range_low`, `dti`, `emp_length`, engineered `dti_to_fico`, and grouped `addr_state` (`CA` dropped reference; unlisted states mapped to `OTHER`).
2. **Stage 2 — Future Repayment Risk (`repayment_risk`: `0 = Fully Paid`, `1 = Charged Off`)**
   - Model: `LogisticRegression` trained on a `SMOTE`-balanced training split (`models/stage2_repayment_model.joblib`)
   - Features: 42 encoded features including `loan_to_income`, `installment_to_monthly_inc`, `grade`, `home_ownership`, `verification_status`, `purpose`, and 8 standardized `occupation_category` groups (`Management`, `Healthcare`, `Tech_Engineering`, `Education`, `Finance_Sales`, `Owner_SelfEmployed`, `Operations_Admin`, `Other`).
3. **Interest Rate Pricing**
   - Model: Degree-6 `PolynomialFeatures` + `StandardScaler` + `Ridge` pipeline (`models/stage2_pricing_ridge_model.joblib`) estimating suggested APR from FICO score.

### Privacy & Design Guarantees
- **PII Separation:** Borrower `name` and `phone` are stored in MySQL for officer lookup and contact only. They are never passed into `Stage1Request`, `Stage2Request`, `PredictLoanRequest`, any scaler, or any ML model.
- **Train-Only Preprocessing:** `StandardScaler` and `SMOTE` in both notebooks are fitted strictly on training splits after `train_test_split`.
- **Resilient Storage:** Reads MySQL credentials from environment variables (`MYSQL_*`) with transactional `commit()`/`rollback()` and automatic thread-safe in-memory fallback when MySQL is offline.

---

## Project Structure

```text
project/
├── notebooks/
│   ├── model1_eligibility.ipynb              # Stage 1 training & artifact export
│   └── model2_repayment_risk.ipynb           # Stage 2 training, occupation mapping & Ridge pricing
├── models/
│   ├── stage1_approval_model.joblib
│   ├── stage1_scaler.joblib
│   ├── stage1_features.joblib
│   ├── stage1_test_data.joblib
│   ├── stage2_repayment_model.joblib
│   ├── stage2_scaler.joblib
│   ├── stage2_features.joblib
│   ├── stage2_test_data.joblib
│   ├── stage2_decision_threshold.joblib
│   └── stage2_pricing_ridge_model.joblib
├── backend/
│   ├── __init__.py
│   ├── schema.sql                            # MySQL schema (borrowers & review_notes)
│   ├── db.py                                 # MySQL connection, transactions & memory fallback
│   ├── borrower_routes.py                    # CRUD, notes, summary, PII stripping & normalization
│   ├── main.py                               # FastAPI app, ML inference & governance endpoints
│   └── seed_borrowers.py                     # Seeds 8 diverse sample borrowers when empty
├── frontend/
│   ├── index.html                            # Single-page Loan Officer workspace
│   ├── styles.css                            # Clean government-portal stylesheet
│   └── app.js                                # Vanilla JS (fetch, async/await, basic DOM)
├── requirements.txt
└── README.md
```

---

## Database Schema

Defined in `backend/schema.sql` (and auto-created if missing by `backend/db.py`):

- **`borrowers`**: `id` (`AUTO_INCREMENT` PK), `name`, `phone`, `occupation`, `loan_amnt`, `fico`, `dti`, `emp_length`, `state`, `eligible`, `default_prob`, `risk_level`, `status`, `created_at`.
- **`review_notes`**: `id` (`AUTO_INCREMENT` PK), `borrower_id` (`FOREIGN KEY` -> `borrowers(id) ON DELETE CASCADE`), `note_text`, `created_at`.

---

## Workspace & API Features

### Frontend Views (`frontend/`)
- **Borrower Desk:** Filter by occupation pill, decision status (`All`, `Approved`, `Review`, `Rejected`), or name/phone search; click any borrower to view their Case File, Stage 1/2 breakdown, risk meter, Edit/Delete actions, and persistent Officer Review Notes; create or edit borrowers via the guided intake modal.
- **What-If & Compare:** Run non-persistent loan scenarios against `/predict` and compare two borrowers side by side.
- **Portfolio Summary:** Live KPI cards and horizontal bar charts for Loan Decisions, Risk Distribution, and Borrowers by Occupation.
- **Policy & Fairness:** Interactive false-approval penalty slider (`2:1`–`10:1`) for Stage 1 cost optimization, subgroup false-positive-rate audit (`home_ownership`, `grade`, `occupation_category`), and global Stage 2 model drivers.

### FastAPI Endpoints (`backend/main.py` & `backend/borrower_routes.py`)
| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/` | Serves the Loan Officer Workspace UI |
| `GET` | `/health` | Basic server, storage, and model load status |
| `GET` | `/api/status` | Storage mode (`mysql` / `memory`), error details, and Stage 2 status (`?retry=true`) |
| `POST` | `/predict` | Combined Stage 1 + Stage 2 + Ridge APR scoring |
| `POST` | `/api/predict/stage1` | Stage 1 eligibility prediction |
| `POST` | `/api/predict/stage2` | Stage 2 default probability & suggested APR |
| `GET` | `/api/occupations` | Canonical occupation categories and UI labels |
| `GET` / `POST` | `/api/borrowers` | List/filter borrowers or score & save a new borrower |
| `GET` / `PUT` / `DELETE` | `/api/borrowers/{bid}` | Fetch, update, or delete a borrower by `id` |
| `GET` / `POST` | `/api/borrowers/{bid}/notes` | Read or append officer review notes |
| `GET` | `/api/dashboard-summary` | Portfolio totals, volume, average risk, and occupation counts |
| `GET` / `POST` | `/api/optimize-threshold` | Cost-matrix Stage 1 cutoff optimization (cached via `TTLCache`) |
| `GET` | `/api/fairness-audit`, `/fairness-audit/{group_by}` | Subgroup false-positive-rate audit (cached via `TTLCache`) |
| `GET` | `/api/model-drivers` | Global Stage 2 coefficients (or Stage 1 feature importances fallback) |

---

## Run Locally (Windows PowerShell)

### 1. Install Dependencies
```powershell
pip install -r requirements.txt
```

### 2. (Optional) Configure Local MySQL
If MySQL is not running, the backend automatically starts in session-memory fallback mode with 8 sample borrowers. To persist to local MySQL:

```powershell
mysql -u root -p < backend/schema.sql

$env:MYSQL_HOST     = "localhost"
$env:MYSQL_PORT     = "3306"
$env:MYSQL_USER     = "root"
$env:MYSQL_PASSWORD = "your_mysql_password"
$env:MYSQL_DATABASE = "loan_desk"

python backend/seed_borrowers.py
```

### 3. Start the Server
```powershell
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

- **UI:** http://127.0.0.1:8000/
- **API Docs (Swagger):** http://127.0.0.1:8000/docs

---

## Deploying on Render + TiDB Cloud Serverless

1. Create a free **TiDB Cloud Serverless** cluster at `https://tidbcloud.com/`, enable public endpoint (`0.0.0.0/0`), generate a password, and seed the database from PowerShell (`MYSQL_PORT=4000`, `MYSQL_DATABASE=test`).
2. Create a **Render Web Service** connected to this repository:
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`
   - **Environment Variables:** `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE`
3. Verify `/api/status` returns `"mysql_connected": true` and `"stage2_loaded": true`.
