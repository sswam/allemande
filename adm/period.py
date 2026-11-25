#!/usr/bin/env python3-allemande

"""
Calculate and describe the current period cycle.
"""

import sys
from datetime import datetime

from ally.cache import cache  # type: ignore
from ally import main  # type: ignore
from settings import PATH_AGENTS  # type: ignore

__version__ = "0.1.1"


def get_period(now: datetime, period: int, period_length: int = 28):
    """Get the period description, day, and length."""
    day_count = now.toordinal() + now.hour / 24 + now.minute / 1440 + now.second / 86400
    period_days = cache.load(str(PATH_AGENTS/"period.txt")) or " "
    period_days = period_days.splitlines()
    period_days_len = len(period_days)
    period_day = (day_count + period) % period_length
    period_day_desc = f"[it's day {int(period_day)} of my cycle]"
    period_index = int(period_day * period_days_len // period_length)
    line = period_days[period_index]
    period_desc = f"{period_day_desc} " + line.split("\t")[1]
    return period, period_desc, period_day, period_length


def period(
    period: int,
    length: int = 28,
) -> None:
    """CLI entry point for period calculation."""
    now = datetime.now()
    res = get_period(now, period, length)
    print("\t".join(map(str, res)))


def setup_args(arg):
    """Set up the command-line arguments."""
    arg("period", help="period offset")
    arg("-l", "--length", help="period length")


if __name__ == "__main__":
    main.go(period, setup_args)
