import os
import threading
from datetime import datetime
import mysql.connector

# Thread lock so in-memory fallback operations stay safe under concurrent requests.
_lock = threading.Lock()
_use_memory_fallback = False
_last_mysql_error = ""
_next_id = 1
_next_note_id = 1

# Seeded fallback borrowers used only when local MySQL is not running.
_SEED_BORROWERS = [
    {
        "name": "Priya Sharma",
        "phone": "555-0142",
        "occupation": "Engineer",
        "loan_amnt": 14000,
        "fico": 745,
        "dti": 14.5,
        "emp_length": 6,
        "state": "CA",
        "eligible": True,
        "default_prob": 0.14,
        "risk_level": "Low",
        "status": "Approved",
    },
    {
        "name": "Marcus Vance",
        "phone": "555-0188",
        "occupation": "Shop Owner",
        "loan_amnt": 24000,
        "fico": 665,
        "dti": 29.0,
        "emp_length": 4,
        "state": "TX",
        "eligible": True,
        "default_prob": 0.41,
        "risk_level": "Medium",
        "status": "Review",
    },
    {
        "name": "Elena Rostova",
        "phone": "555-0194",
        "occupation": "Nurse",
        "loan_amnt": 10000,
        "fico": 720,
        "dti": 18.0,
        "emp_length": 5,
        "state": "NY",
        "eligible": True,
        "default_prob": 0.20,
        "risk_level": "Low",
        "status": "Approved",
    },
    {
        "name": "Devon Brooks",
        "phone": "555-0117",
        "occupation": "Driver",
        "loan_amnt": 28000,
        "fico": 605,
        "dti": 38.5,
        "emp_length": 1,
        "state": "FL",
        "eligible": False,
        "default_prob": 0.68,
        "risk_level": "High",
        "status": "Rejected",
    },
    {
        "name": "Hannah Kim",
        "phone": "555-0163",
        "occupation": "Teacher",
        "loan_amnt": 12000,
        "fico": 705,
        "dti": 21.0,
        "emp_length": 7,
        "state": "WA",
        "eligible": True,
        "default_prob": 0.25,
        "risk_level": "Low",
        "status": "Approved",
    },
    {
        "name": "Carlos Mendez",
        "phone": "555-0175",
        "occupation": "Farmer",
        "loan_amnt": 32000,
        "fico": 640,
        "dti": 33.0,
        "emp_length": 3,
        "state": "IL",
        "eligible": True,
        "default_prob": 0.56,
        "risk_level": "Medium",
        "status": "Review",
    },
    {
        "name": "Nadia Okafor",
        "phone": "555-0129",
        "occupation": "Management",
        "loan_amnt": 18000,
        "fico": 760,
        "dti": 12.0,
        "emp_length": 8,
        "state": "NJ",
        "eligible": True,
        "default_prob": 0.11,
        "risk_level": "Low",
        "status": "Approved",
    },
    {
        "name": "Trevor Reid",
        "phone": "555-0151",
        "occupation": "Finance_Sales",
        "loan_amnt": 35000,
        "fico": 595,
        "dti": 42.0,
        "emp_length": 1,
        "state": "OH",
        "eligible": False,
        "default_prob": 0.72,
        "risk_level": "High",
        "status": "Rejected",
    },
]

_memory_borrowers = []
_memory_notes = []


def _init_memory_seed():
    global _next_id, _next_note_id
    if _memory_borrowers:
        return
    for item in _SEED_BORROWERS:
        row = dict(item)
        row["id"] = _next_id
        _next_id += 1
        _memory_borrowers.append(row)
    _memory_notes.append({
        "id": _next_note_id,
        "borrower_id": 2,
        "note_text": "Verified 2025 business tax schedule; cash flow steady despite higher DTI.",
        "created_at": "2026-11-30 09:15:00",
    })
    _next_note_id += 1


_init_memory_seed()


def get_connection():
    # Read MySQL credentials strictly from environment variables (no hardcoded secrets).
    return mysql.connector.connect(
        host=os.environ.get("MYSQL_HOST", "localhost"),
        port=int(os.environ.get("MYSQL_PORT", "3306")),
        user=os.environ.get("MYSQL_USER", "root"),
        password=os.environ.get("MYSQL_PASSWORD", ""),
        database=os.environ.get("MYSQL_DATABASE", "loan_desk"),
        connection_timeout=30,
    )


def _row_from_borrower(bid, b):
    return {
        "id": bid,
        "name": b.name,
        "phone": getattr(b, "phone", "") or "",
        "occupation": b.occupation,
        "loan_amnt": int(b.loan_amnt),
        "fico": int(b.fico),
        "dti": float(b.dti),
        "emp_length": int(b.emp_length),
        "state": b.state,
        "eligible": bool(b.eligible),
        "default_prob": float(b.default_prob),
        "risk_level": b.risk_level,
        "status": b.status,
    }


def _enable_memory_fallback(err):
    global _use_memory_fallback, _last_mysql_error
    _last_mysql_error = str(err)
    if not _use_memory_fallback:
        print(f"MySQL unavailable ({err}); skipping MySQL and using in-memory store.")
        _use_memory_fallback = True


def get_mysql_error():
    return _last_mysql_error


def _ensure_tables(conn):
    cur = conn.cursor()
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS borrowers (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(120) NOT NULL,
            phone VARCHAR(40) NOT NULL DEFAULT '',
            occupation VARCHAR(80) NOT NULL,
            loan_amnt INT NOT NULL,
            fico INT NOT NULL,
            dti DOUBLE NOT NULL,
            emp_length INT NOT NULL,
            state VARCHAR(20) NOT NULL,
            eligible BOOLEAN NOT NULL,
            default_prob DOUBLE NOT NULL,
            risk_level VARCHAR(20) NOT NULL,
            status VARCHAR(20) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS review_notes (
            id INT AUTO_INCREMENT PRIMARY KEY,
            borrower_id INT NOT NULL,
            note_text VARCHAR(500) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (borrower_id) REFERENCES borrowers(id) ON DELETE CASCADE
        )
        """
    )
    conn.commit()
    cur.close()


def _ensure_notes_table(conn):
    _ensure_tables(conn)


def _close_db(conn, cur=None, rollback=False):
    """Safely roll back an open transaction on error and close cursor/connection."""
    if rollback and conn is not None:
        try:
            conn.rollback()
        except (mysql.connector.Error, OSError):
            pass
    if cur is not None:
        try:
            cur.close()
        except (mysql.connector.Error, OSError):
            pass
    if conn is not None:
        try:
            conn.close()
        except (mysql.connector.Error, OSError):
            pass


def get_storage_mode(retry=False):
    global _use_memory_fallback, _last_mysql_error
    if retry:
        _use_memory_fallback = False
    if _use_memory_fallback:
        return "memory"
    conn = None
    try:
        conn = get_connection()
        _last_mysql_error = ""
        return "mysql"
    except (mysql.connector.Error, OSError) as err:
        _enable_memory_fallback(err)
        return "memory"
    finally:
        _close_db(conn)


def get_all_borrowers(occupation=None):
    if not _use_memory_fallback:
        conn = None
        cur = None
        try:
            conn = get_connection()
            _ensure_tables(conn)
            cur = conn.cursor(dictionary=True)
            if occupation and occupation != "All":
                cur.execute(
                    "SELECT * FROM borrowers WHERE occupation = %s ORDER BY id DESC",
                    (occupation,),
                )
            else:
                cur.execute("SELECT * FROM borrowers ORDER BY id DESC")
            rows = cur.fetchall()
            for r in rows:
                r.setdefault("phone", "")
            return rows
        except (mysql.connector.Error, OSError) as err:
            _enable_memory_fallback(err)
        finally:
            _close_db(conn, cur)

    with _lock:
        rows = [dict(row) for row in reversed(_memory_borrowers)]
        if occupation and occupation != "All":
            rows = [r for r in rows if r["occupation"] == occupation]
        return rows


def get_borrower_by_id(bid):
    if not _use_memory_fallback:
        conn = None
        cur = None
        try:
            conn = get_connection()
            cur = conn.cursor(dictionary=True)
            cur.execute("SELECT * FROM borrowers WHERE id = %s", (bid,))
            row = cur.fetchone()
            if row:
                row.setdefault("phone", "")
            return row
        except (mysql.connector.Error, OSError) as err:
            _enable_memory_fallback(err)
        finally:
            _close_db(conn, cur)

    with _lock:
        for row in _memory_borrowers:
            if row["id"] == bid:
                return dict(row)
        return None


def insert_borrower(b):
    global _next_id
    if not _use_memory_fallback:
        conn = None
        cur = None
        try:
            conn = get_connection()
            _ensure_tables(conn)
            conn.start_transaction()
            cur = conn.cursor(dictionary=True)
            sql = """
                INSERT INTO borrowers
                (name, phone, occupation, loan_amnt, fico, dti, emp_length, state, eligible, default_prob, risk_level, status)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """
            vals = (
                b.name, getattr(b, "phone", "") or "", b.occupation, b.loan_amnt, b.fico, b.dti, b.emp_length,
                b.state, b.eligible, b.default_prob, b.risk_level, b.status
            )
            cur.execute(sql, vals)
            new_id = cur.lastrowid
            cur.execute("SELECT * FROM borrowers WHERE id = %s", (new_id,))
            row = cur.fetchone()
            conn.commit()
            if row:
                row.setdefault("phone", getattr(b, "phone", "") or "")
            return row
        except (mysql.connector.Error, OSError) as err:
            _close_db(conn, cur, rollback=True)
            conn = None
            cur = None
            _enable_memory_fallback(err)
        finally:
            _close_db(conn, cur)

    with _lock:
        row = _row_from_borrower(_next_id, b)
        _next_id += 1
        _memory_borrowers.append(row)
        return dict(row)


def update_borrower(bid, b):
    if not _use_memory_fallback:
        conn = None
        cur = None
        try:
            conn = get_connection()
            _ensure_tables(conn)
            conn.start_transaction()
            cur = conn.cursor(dictionary=True)
            sql = """
                UPDATE borrowers SET
                name=%s, phone=%s, occupation=%s, loan_amnt=%s, fico=%s, dti=%s, emp_length=%s,
                state=%s, eligible=%s, default_prob=%s, risk_level=%s, status=%s
                WHERE id=%s
            """
            vals = (
                b.name, getattr(b, "phone", "") or "", b.occupation, b.loan_amnt, b.fico, b.dti, b.emp_length,
                b.state, b.eligible, b.default_prob, b.risk_level, b.status, bid
            )
            cur.execute(sql, vals)
            cur.execute("SELECT * FROM borrowers WHERE id = %s", (bid,))
            row = cur.fetchone()
            conn.commit()
            if row:
                row.setdefault("phone", getattr(b, "phone", "") or "")
            return row
        except (mysql.connector.Error, OSError) as err:
            _close_db(conn, cur, rollback=True)
            conn = None
            cur = None
            _enable_memory_fallback(err)
        finally:
            _close_db(conn, cur)

    with _lock:
        for idx, existing in enumerate(_memory_borrowers):
            if existing["id"] == bid:
                updated = _row_from_borrower(bid, b)
                if not updated["phone"]:
                    updated["phone"] = existing.get("phone", "")
                _memory_borrowers[idx] = updated
                return dict(updated)
        return None


def delete_borrower(bid):
    if not _use_memory_fallback:
        conn = None
        cur = None
        try:
            conn = get_connection()
            conn.start_transaction()
            cur = conn.cursor()
            cur.execute("DELETE FROM borrowers WHERE id = %s", (bid,))
            conn.commit()
            return
        except (mysql.connector.Error, OSError) as err:
            _close_db(conn, cur, rollback=True)
            conn = None
            cur = None
            _enable_memory_fallback(err)
        finally:
            _close_db(conn, cur)

    with _lock:
        _memory_borrowers[:] = [row for row in _memory_borrowers if row["id"] != bid]
        _memory_notes[:] = [n for n in _memory_notes if n["borrower_id"] != bid]


def _format_note_row(row):
    if row and row.get("created_at") is not None and hasattr(row["created_at"], "strftime"):
        row["created_at"] = row["created_at"].strftime("%Y-%m-%d %H:%M:%S")
    return row


def get_notes_for_borrower(bid):
    if not _use_memory_fallback:
        conn = None
        cur = None
        try:
            conn = get_connection()
            _ensure_notes_table(conn)
            cur = conn.cursor(dictionary=True)
            cur.execute(
                "SELECT id, borrower_id, note_text, created_at "
                "FROM review_notes WHERE borrower_id = %s ORDER BY id DESC",
                (bid,),
            )
            rows = [_format_note_row(r) for r in cur.fetchall()]
            return rows
        except (mysql.connector.Error, OSError) as err:
            _enable_memory_fallback(err)
        finally:
            _close_db(conn, cur)

    with _lock:
        return [dict(n) for n in reversed(_memory_notes) if n["borrower_id"] == bid]


def insert_note_for_borrower(bid, note_text):
    global _next_note_id
    if not _use_memory_fallback:
        conn = None
        cur = None
        try:
            conn = get_connection()
            _ensure_notes_table(conn)
            conn.start_transaction()
            cur = conn.cursor(dictionary=True)
            cur.execute(
                "INSERT INTO review_notes (borrower_id, note_text) VALUES (%s, %s)",
                (bid, note_text),
            )
            new_id = cur.lastrowid
            cur.execute(
                "SELECT id, borrower_id, note_text, created_at "
                "FROM review_notes WHERE id = %s",
                (new_id,),
            )
            row = _format_note_row(cur.fetchone())
            conn.commit()
            return row
        except (mysql.connector.Error, OSError) as err:
            _close_db(conn, cur, rollback=True)
            conn = None
            cur = None
            _enable_memory_fallback(err)
        finally:
            _close_db(conn, cur)

    with _lock:
        note = {
            "id": _next_note_id,
            "borrower_id": bid,
            "note_text": note_text,
            "created_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        }
        _next_note_id += 1
        _memory_notes.append(note)
        return dict(note)
