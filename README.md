# Imperial — Loan Officer Workspace
### Two-Stage Loan Eligibility & Repayment Risk Decision Support System

A full-stack credit underwriting decision-support web application built for **Loan Officers / Underwriters**. It combines a **two-stage Machine Learning pipeline** (historical loan eligibility + future repayment default risk + Ridge interest-rate pricing), a **FastAPI** backend, **MySQL / TiDB Cloud** persistence (with automatic in-memory fallback), and a clean **HTML/CSS/vanilla JavaScript** single-page workspace.

---

## 1. Key Features & Design Principles

- **Two-Stage ML Underwriting Pipeline**
  - **Stage 1 (Historical Loan Eligibility):** Random Forest classifier trained on accepted and rejected loan applications (`approval_status`: `1 = Approved`, `0 = Rejected`) using `loan_amnt`, `fico_range_low`, `dti`, `emp_length`, engineered `dti_to_fico`, and top-10 `addr_state` one-hot encoding (`CA` reference, unlisted states mapped to `OTHER`).
  - **Stage 2 (Future Repayment Risk):** Logistic Regression classifier trained on resolved accepted loans (`repayment_risk`: `0 = Fully Paid`, `1 = Charged Off`) with SMOTE class balancing, engineered `loan_to_income` and `installment_to_monthly_inc` ratios, and 8 standardized `occupation_category` groups (`Management`, `Healthcare`, `Tech_Engineering`, `Education`, `Finance_Sales`, `Owner_SelfEmployed`, `Operations_Admin`, `Other`).
  - **Ridge APR Pricing Model:** Polynomial + Ridge regression pipeline (`stage2_pricing_ridge_model.joblib`) that suggests an interest rate (clamped between `4.0%` and `36.0%`) from the borrower's FICO score.
- **Strict PII Separation:** `name` and `phone` are stored in MySQL strictly for officer lookup and contact. They are **never** included in ML request schemas (`Stage1Request`, `Stage2Request`, `PredictLoanRequest`) or passed into any scaler or model.
- **Decision Policy Cutoffs:**
  - Stage 1 `eligible == False` -> **`Rejected`**
  - Stage 1 `eligible == True` and Stage 2 `default_prob >= 0.35` -> **`Review`** (borderline / elevated risk)
  - Stage 1 `eligible == True` and Stage 2 `default_prob < 0.35` -> **`Approved`**
  - Risk tiers: `< 0.35` (`Low`), `0.35–0.59` (`Medium`), `>= 0.60` (`High`)
- **Governance & Analytics Tools:**
  - Interactive **What-If Risk Calculator** (`POST /predict`, non-persistent) & **Side-by-Side Borrower Comparison**
  - **Portfolio Summary** KPIs & bar charts (`GET /api/dashboard-summary`)
  - **Cost-Optimal Stage 1 Cutoff Optimizer** (`GET /api/optimize-threshold`) with `TTLCache`
  - **Subgroup Fairness Audit** across `home_ownership`, `grade`, and `occupation_category` (`GET /fairness-audit/{group_by}`)
  - **Global Model Drivers** (`GET /api/model-drivers`)

---

## 2. Project Directory Structure

```text
project/
├── notebooks/
│   ├── model1_eligibility.ipynb           # Stage 1 training, evaluation & joblib export
│   └── model2_repayment_risk.ipynb        # Stage 2 training, occupation grouping & Ridge pricing export
├── models/                                # Serialized ML artifacts (10 .joblib files)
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
│   ├── __init__.py                        # Package marker for `uvicorn backend.main:app`
│   ├── schema.sql                         # MySQL DDL (borrowers + review_notes)
│   ├── db.py                              # Env-var MySQL helper with transactions & memory fallback
│   ├── borrower_routes.py                 # CRUD, review notes, occupation/state normalization, PII isolation
│   ├── main.py                            # FastAPI entry point (loads models, mounts router & frontend)
│   └── seed_borrowers.py                  # Seeds 8 diverse borrowers when DB is empty
├── frontend/
│   ├── index.html                         # Semantic HTML5 workspace
│   ├── styles.css                         # Clean official portal stylesheet
│   └── app.js                             # Beginner-friendly vanilla JS (fetch, async/await, setTimeout)
├── requirements.txt                       # Python dependencies
├── .gitattributes                         # Git LFS tracking for stage2_repayment_model.joblib
└── .gitignore                             # Excludes raw CSV datasets, .env, .venv, and caches
```

---

## 3. End-to-End Execution Flow

```mermaid
flowchart LR
    UI["Frontend (index.html + app.js)"] -->|"HTTP JSON (fetch)"| API["FastAPI (backend/main.py)"]
    API -->|"CRUD & Notes"| Routes["borrower_routes.py"]
    Routes -->|"strip name/phone, normalize state & occupation"| ML["Stage 1 RF + Stage 2 LR + Ridge APR (.joblib)"]
    Routes -->|"SQL transaction (commit / rollback)"| DB["db.py -> MySQL / TiDB Cloud (or Memory Fallback)"]
    API -->|"Serves static files"| UI
```

1. **Startup (`backend/main.py`):** Loads all Stage 1, Stage 2, and Ridge pricing `.joblib` artifacts from `models/`, registers prediction/driver/pricing hooks on `borrower_routes.py`, attaches CORS and `no-store` static cache headers, mounts `borrower_router` (`/api/*`), and serves `frontend/` at `/`.
2. **Initial Page Load (`frontend/app.js`):** Calls `GET /api/status` and `GET /api/borrowers`. If MySQL is reachable, the status pill shows **`Live Data (MySQL)`**; if MySQL is offline, `backend/db.py` switches to a thread-safe pre-seeded in-memory store (`Session Memory`); if FastAPI itself is unreachable, `app.js` loads local `SAMPLE_BORROWERS`.
3. **Creating / Editing a Borrower:**
   - Submitting the **+ New Borrower** form sends a `POST /api/borrowers` (or `POST /predict` + `PUT /api/borrowers/{id}`) request.
   - `borrower_routes.py` validates bounds via Pydantic (`BorrowerSchema`), normalizes `state` (`normalize_state`) and `occupation` (`normalize_occupation`), passes **only** financial/credit/location/occupation features to `predict_loan_internal()`, and writes the scored record inside an explicit MySQL transaction (`start_transaction()` -> `commit()`, with `rollback()` on error).
4. **Case Review & Notes:** Clicking any borrower row opens their Case File view with Stage 1 eligibility, Stage 2 repayment risk bar, suggested APR, Edit/Delete actions, and persistent officer review notes (`review_notes` table with `ON DELETE CASCADE`).

---

## 4. Database Schema (`backend/schema.sql`)

Two tables are created automatically by `backend/db.py` (or manually via `backend/schema.sql`):

- **`borrowers`**: `id` (`INT AUTO_INCREMENT PRIMARY KEY`), `name`, `phone`, `occupation`, `loan_amnt`, `fico`, `dti`, `emp_length`, `state`, `eligible`, `default_prob`, `risk_level`, `status`, `created_at`.
- **`review_notes`**: `id` (`INT AUTO_INCREMENT PRIMARY KEY`), `borrower_id` (`FOREIGN KEY REFERENCES borrowers(id) ON DELETE CASCADE`), `note_text`, `created_at`.

All single-record queries, updates, deletions, and note lookups use the integer `id` / `borrower_id` primary/foreign keys so duplicate borrower names never collide.

---

## 5. API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/` | Serves the Loan Officer Workspace UI |
| `GET` | `/health` | Service health + model load & storage status |
| `GET` | `/api/status` | Storage mode (`mysql` / `memory`), `mysql_error`, `stage2_loaded` (`?retry=true` rechecks MySQL) |
| `POST` | `/predict` | Combined Stage 1 + Stage 2 + Ridge APR prediction (non-persistent) |
| `POST` | `/api/predict/stage1` | Stage 1 Random Forest eligibility prediction |
| `POST` | `/api/predict/stage2` | Stage 2 default risk + Ridge suggested APR prediction |
| `GET` | `/api/occupations` | Canonical 8 occupation categories & UI labels |
| `GET` | `/api/borrowers` | List borrowers (optional `?occupation=` filter) |
| `GET` | `/api/borrowers/{bid}` | Fetch a single borrower by `id` |
| `POST` | `/api/borrowers` | Score (excluding PII) & create a borrower in MySQL/memory |
| `PUT` | `/api/borrowers/{bid}` | Update a borrower record |
| `DELETE` | `/api/borrowers/{bid}` | Delete a borrower (cascades `review_notes`) |
| `GET` | `/api/borrowers/{bid}/notes` | List officer review notes for a borrower |
| `POST` | `/api/borrowers/{bid}/notes` | Add a review note (`1–500` chars) |
| `GET` | `/api/dashboard-summary` | Portfolio totals, volume, average risk & occupation breakdown |
| `GET`/`POST` | `/api/optimize-threshold` | Cost-optimal Stage 1 cutoff across `0.05–0.95` (`TTLCache`) |
| `GET` | `/api/fairness-audit` | Subgroup false-positive rate audit (default: `home_ownership`) |
| `GET` | `/fairness-audit/{group_by}` | Subgroup audit by `home_ownership`, `grade`, or `occupation_category` |
| `GET` | `/api/model-drivers` | Global Stage 2 logistic regression coefficients (or Stage 1 importances) |

Interactive Swagger documentation is available at `/docs`.

---

## 6. Running Locally (Windows PowerShell)

### 1. Install Dependencies
```powershell
cd c:\Users\GOUTHAM\Desktop\project
pip install -r requirements.txt
```

### 2. (Optional) Configure Local MySQL
If you have local MySQL running (skip this step to run with the built-in in-memory fallback):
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

Open **http://127.0.0.1:8000/** in your browser (or **http://127.0.0.1:8000/docs** for Swagger).

---

## 7. Cloud Deployment (Render + TiDB Cloud Serverless)

Because `frontend/app.js` derives `API_BASE_URL` from `window.location.origin`, no frontend URL changes are required for deployment.

1. **Create Free Cloud MySQL on [TiDB Cloud](https://tidbcloud.com/):**
   - Create a **Serverless** cluster, enable **Public** endpoint with IP access `0.0.0.0/0`, generate a password, and note `Host`, `Port` (`4000`), `User`, `Password`, and `Database` (`test` or `loan_desk`).
2. **Seed TiDB Cloud Once from PowerShell:**
   ```powershell
   $env:MYSQL_HOST     = "<your-tidb-host>"
   $env:MYSQL_PORT     = "4000"
   $env:MYSQL_USER     = "<your-tidb-user>"
   $env:MYSQL_PASSWORD = "<your-tidb-password>"
   $env:MYSQL_DATABASE = "test"

   python backend/seed_borrowers.py
   ```
3. **Deploy on [Render](https://dashboard.render.com/):**
   - **Runtime:** `Python 3`
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`
   - **Environment Variables:** `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE`
4. **Verify Live Deployment:**
   - Check `https://<your-service>.onrender.com/api/status` -> confirm `"storage": "mysql"`, `"mysql_connected": true`, and `"stage2_loaded": true`.
   - Open `https://<your-service>.onrender.com/` -> top-right badge reads **`Live Data (MySQL)`**.
