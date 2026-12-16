"""请求 sec.gov 时用的 User-Agent。

SEC 对不带邮箱的 User-Agent 返回 403,并要求填可联系的地址。默认值是占位地址(能通过,但不是真实联系方式);
在仓库 Secret `SEC_CONTACT_EMAIL` 里填真实邮箱即可替换,邮箱不进公开仓库。GitHub noreply 地址实测会被 403。
"""
from __future__ import annotations

import os

PLACEHOLDER_EMAIL = "admin@example.com"


def user_agent() -> dict:
    email = (os.environ.get("SEC_CONTACT_EMAIL") or "").strip()
    if "@" not in email or " " in email:
        email = PLACEHOLDER_EMAIL
    return {"User-Agent": f"stock-analysis-dashboard {email}"}
