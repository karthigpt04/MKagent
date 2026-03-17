from dataclasses import dataclass, field
from enum import Enum
from typing import List
from datetime import date

class BookStatus(Enum):
    AVAILABLE = "available"
    CHECKED_OUT = "checked_out"
    RESERVED = "reserved"
    LOST = "lost"


@dataclass
class Book:
    isbn: str
    title: str
    author: str
    year: int
    status: BookStatus = field(default=BookStatus.AVAILABLE)
    copies: int = field(default=1)
    tags: List[str] = field(default_factory=list)

    @property
    def available_copies(self) -> int:
        if self.status == BookStatus.AVAILABLE:
            return self.copies
        elif self.status == BookStatus.CHECKED_OUT:
            return 0
        elif self.status == BookStatus.RESERVED:
            return max(0, self.copies - 1)
        elif self.status == BookStatus.LOST:
            return 0

    def matches_query(self, query: str) -> bool:
        query_lower = query.lower()
        return (
            query_lower in self.title.lower() or
            query_lower in self.author.lower() or
            query_lower in self.isbn or
            any(query_lower in tag.lower() for tag in self.tags)
        )


@dataclass
class Member:
    member_id: str
    name: str
    email: str
    joined: str  # ISO date
    max_loans: int = field(default=3)
    active: bool = field(default=True)


@dataclass
class Loan:
    loan_id: str
    isbn: str
    member_id: str
    checkout_date: str  # ISO date
    due_date: str  # ISO date
    returned_date: str | None = field(default=None)

    @property
    def is_overdue(self) -> bool:
        if self.returned_date is not None:
            return False
        # For simplicity, we'll assume dates are comparable as strings
        # In a real implementation, we'd parse them into date objects
        return self.due_date < str(date.today())

    @property
    def days_out(self) -> int:
        # For simplicity, we'll assume dates are comparable as strings
        # In a real implementation, we'd parse them into date objects
        from datetime import datetime
        checkout = datetime.strptime(self.checkout_date, "%Y-%m-%d")
        if self.returned_date:
            return (datetime.strptime(self.returned_date, "%Y-%m-%d") - checkout).days
        else:
            return (datetime.today() - checkout).days
