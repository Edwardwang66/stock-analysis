"""流动性好的美股大盘样本,跨 11 个行业、约 115 只。

市场状态的广度与拥挤、公式因子工厂都用这份名单。名单是当前的大盘股,含幸存者偏差:
拿它做回测时要配合时点成分过滤(pit_membership.py)。
"""
from __future__ import annotations

LARGE_CAPS = [
    # Information Technology
    "AAPL", "MSFT", "NVDA", "AVGO", "ORCL", "CRM", "ADBE", "AMD", "CSCO", "ACN",
    "INTC", "QCOM", "TXN", "IBM", "AMAT", "MU", "ADI", "LRCX", "KLAC", "NOW", "INTU",
    # Communication Services
    "GOOGL", "META", "DIS", "VZ", "T", "NFLX", "TMUS", "CMCSA", "CHTR",
    # Consumer Discretionary
    "AMZN", "HD", "MCD", "NKE", "LOW", "SBUX", "TSLA", "BKNG", "TJX", "ORLY", "MAR",
    # Consumer Staples
    "PG", "KO", "PEP", "WMT", "COST", "MDLZ", "CL", "MO", "PM", "TGT",
    # Financials
    "JPM", "BAC", "WFC", "GS", "MS", "C", "AXP", "BLK", "SCHW", "SPGI", "CB", "PGR", "PNC", "USB",
    # Health Care
    "UNH", "JNJ", "LLY", "ABBV", "MRK", "PFE", "TMO", "ABT", "DHR", "BMY", "AMGN", "MDT", "GILD", "CVS", "ISRG",
    # Energy
    "XOM", "CVX", "COP", "SLB", "EOG", "MPC", "PSX",
    # Industrials
    "CAT", "GE", "HON", "UNP", "BA", "RTX", "DE", "LMT", "UPS", "ADP", "ETN", "EMR",
    # Materials
    "LIN", "SHW", "APD", "FCX", "NEM", "ECL",
    # Utilities
    "NEE", "DUK", "SO", "D", "AEP",
    # Real Estate
    "AMT", "PLD", "EQIX", "PSA", "O",
]
