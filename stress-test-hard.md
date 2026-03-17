# Stress Test — Library Management System (Hard)

Build a Python library management system in `libsys/`. This task is designed to stress-test error recovery, cross-file dependencies, compaction survival, and edit-file workflows.

## Project Structure

```
libsys/
  __init__.py
  models.py
  catalog.py
  members.py
  loans.py
  search.py
  reports.py
  validators.py
```

## Requirements

### `libsys/validators.py`
- `validate_isbn(isbn: str) -> bool` — ISBN-13 only: exactly 13 digits, last digit is check digit. Check digit formula: take first 12 digits, multiply alternately by 1 and 3, sum them, check digit = (10 - (sum % 10)) % 10
- `validate_email(email: str) -> str` — returns normalized lowercase email if valid (contains exactly one @, has domain with dot), raises ValueError otherwise
- `validate_year(year: int) -> int` — must be between 1450 and current year inclusive, raises ValueError otherwise
- `sanitize_title(title: str) -> str` — strip whitespace, collapse multiple spaces to single, title-case each word

### `libsys/models.py`
- `import dataclasses, enum`
- `class BookStatus(enum.Enum): AVAILABLE = "available"; CHECKED_OUT = "checked_out"; RESERVED = "reserved"; LOST = "lost"`
- `@dataclass class Book:` fields: isbn (str), title (str), author (str), year (int), status (BookStatus default AVAILABLE), copies (int default 1), tags (list[str] default_factory=list)
  - Property `available_copies -> int`: if status is AVAILABLE, return copies. If CHECKED_OUT, return 0. If RESERVED, return max(0, copies - 1). If LOST, return 0.
  - Method `matches_query(query: str) -> bool`: case-insensitive substring match against title, author, isbn, or any tag
- `@dataclass class Member:` fields: member_id (str), name (str), email (str), joined (str, ISO date), max_loans (int default 3), active (bool default True)
- `@dataclass class Loan:` fields: loan_id (str), isbn (str), member_id (str), checkout_date (str), due_date (str), returned_date (str | None default None)
  - Property `is_overdue -> bool`: True if returned_date is None AND due_date < today's date (use datetime.date.today())
  - Property `days_out -> int`: days between checkout_date and (returned_date or today)

### `libsys/catalog.py`
- Class `Catalog` with `self._books: dict[str, Book]` (keyed by isbn)
- `add_book(book: Book) -> None` — validates isbn via validators, raises ValueError if invalid or duplicate
- `get_book(isbn: str) -> Book | None`
- `remove_book(isbn: str) -> bool` — only if status is AVAILABLE, returns False otherwise
- `update_status(isbn: str, status: BookStatus) -> None` — raises KeyError if not found
- `list_books(status: BookStatus | None = None) -> list[Book]` — filter by status if given, sorted by title
- `count_by_status() -> dict[str, int]` — returns {"available": N, "checked_out": N, ...} for all statuses, including zeros

### `libsys/members.py`
- Class `MemberRegistry` with `self._members: dict[str, Member]` (keyed by member_id)
- `register(member: Member) -> None` — validates email via validators, raises ValueError if invalid email or duplicate id
- `get_member(member_id: str) -> Member | None`
- `deactivate(member_id: str) -> bool` — sets active=False, returns True. Returns False if not found.
- `active_members() -> list[Member]` — sorted by name
- `find_by_email(email: str) -> Member | None` — case-insensitive email lookup

### `libsys/loans.py`
- Class `LoanManager` with `self._loans: list[Loan]`, takes catalog (Catalog) and registry (MemberRegistry) in constructor
- `checkout(isbn: str, member_id: str, days: int = 14) -> Loan` — validates: book exists, book is AVAILABLE, member exists, member is active, member hasn't exceeded max_loans (count active loans for member). Sets book status to CHECKED_OUT. Returns new Loan with auto-generated loan_id (f"L{len(self._loans)+1:04d}")
- `return_book(loan_id: str) -> Loan` — finds loan by id, sets returned_date to today, sets book status back to AVAILABLE. Raises KeyError if loan not found or already returned.
- `active_loans(member_id: str | None = None) -> list[Loan]` — loans where returned_date is None, optionally filtered by member_id
- `overdue_loans() -> list[Loan]` — all loans where is_overdue is True, sorted by due_date ascending
- `member_loan_history(member_id: str) -> list[Loan]` — all loans for member, sorted by checkout_date descending

### `libsys/search.py`
- `search_books(catalog: Catalog, query: str, status: BookStatus | None = None) -> list[Book]` — uses Book.matches_query, optionally filter by status, sorted by title
- `search_by_tag(catalog: Catalog, tag: str) -> list[Book]` — case-insensitive tag match, sorted by year descending
- `advanced_search(catalog: Catalog, *, title: str = "", author: str = "", year_from: int = 0, year_to: int = 9999, tags: list[str] | None = None) -> list[Book]` — all conditions must match (AND logic). title/author are case-insensitive substring. year_from/year_to are inclusive range. tags: book must have ALL specified tags (case-insensitive). Return sorted by (year desc, title asc).

### `libsys/reports.py`
- `collection_summary(catalog: Catalog) -> str` — returns multiline string: "Total: N books\nAvailable: N\nChecked out: N\nReserved: N\nLost: N"
- `member_report(registry: MemberRegistry, loan_mgr: LoanManager, member_id: str) -> str` — returns: "Member: {name} ({email})\nActive loans: N\nTotal loans: N\nOverdue: N"
- `popular_books(loan_mgr: LoanManager, top_n: int = 5) -> list[tuple[str, int]]` — returns list of (isbn, loan_count) sorted by count desc, then isbn asc for ties. Count ALL loans (including returned).
- `overdue_report(loan_mgr: LoanManager) -> str` — returns "N overdue loans\n" followed by one line per loan: "  {loan_id}: {isbn} by {member_id} (due {due_date})"

### `libsys/__init__.py`
- Exports: `Book, BookStatus, Member, Loan, Catalog, MemberRegistry, LoanManager`

## Phase 4: Pre-Finish Checklist

Run these commands as needed:

```bash
python3 -c "
from libsys.validators import validate_isbn, validate_email, validate_year, sanitize_title
# ISBN-13 check digit: 9780306406157
assert validate_isbn('9780306406157') == True
assert validate_isbn('9780306406158') == False  # wrong check digit
assert validate_isbn('123') == False  # too short
assert validate_email('Test@Example.COM') == 'test@example.com'
try: validate_email('no-at-sign'); assert False
except ValueError: pass
assert validate_year(2020) == 2020
assert sanitize_title('  hello   world  ') == 'Hello World'
print('validators OK')
"

python3 -c "
from libsys.models import Book, BookStatus, Member, Loan
b = Book('9780306406157', 'Test Book', 'Author', 2020, BookStatus.RESERVED, copies=3)
assert b.available_copies == 2  # RESERVED: copies - 1
b2 = Book('9780306406157', 'Test', 'Auth', 2020, BookStatus.CHECKED_OUT, copies=5)
assert b2.available_copies == 0  # CHECKED_OUT always 0
assert b.matches_query('test')  # case-insensitive title
assert b.matches_query('9780306406157')  # isbn match
assert not b.matches_query('nonexistent')
print('models OK')
"

python3 -c "
from libsys.catalog import Catalog
from libsys.models import Book, BookStatus
c = Catalog()
b = Book('9780306406157', 'Alpha Book', 'Zeta Author', 2020)
c.add_book(b)
assert c.get_book('9780306406157').title == 'Alpha Book'
counts = c.count_by_status()
assert counts['available'] == 1
assert counts['checked_out'] == 0  # must include zeros
assert c.remove_book('9780306406157') == True
assert c.get_book('9780306406157') is None
print('catalog OK')
"

python3 -c "
from libsys.members import MemberRegistry
from libsys.models import Member
r = MemberRegistry()
m = Member('M001', 'Alice', 'alice@test.com', '2024-01-01')
r.register(m)
assert r.find_by_email('ALICE@TEST.COM').name == 'Alice'  # case-insensitive
assert r.deactivate('M001') == True
assert len(r.active_members()) == 0
assert r.deactivate('NOPE') == False
print('members OK')
"

python3 -c "
from libsys.catalog import Catalog
from libsys.members import MemberRegistry
from libsys.loans import LoanManager
from libsys.models import Book, BookStatus, Member
c = Catalog()
c.add_book(Book('9780306406157', 'Book A', 'Auth', 2020))
r = MemberRegistry()
r.register(Member('M001', 'Alice', 'a@b.com', '2024-01-01'))
lm = LoanManager(c, r)
loan = lm.checkout('9780306406157', 'M001', days=14)
assert loan.loan_id == 'L0001'
assert c.get_book('9780306406157').status == BookStatus.CHECKED_OUT
assert len(lm.active_loans()) == 1
assert len(lm.active_loans('M001')) == 1
returned = lm.return_book('L0001')
assert returned.returned_date is not None
assert c.get_book('9780306406157').status == BookStatus.AVAILABLE
assert len(lm.active_loans()) == 0
print('loans OK')
"

python3 -c "
from libsys.catalog import Catalog
from libsys.search import search_books, search_by_tag, advanced_search
from libsys.models import Book, BookStatus
c = Catalog()
c.add_book(Book('9780306406157', 'Python Guide', 'Smith', 2020, tags=['programming', 'python']))
c.add_book(Book('9781234567897', 'Java Guide', 'Jones', 2019, tags=['programming', 'java']))
c.add_book(Book('9780140449136', 'Old Classic', 'Homer', 1500, tags=['classic']))
results = search_books(c, 'guide')
assert len(results) == 2
assert results[0].title == 'Java Guide'  # sorted by title
tag_results = search_by_tag(c, 'programming')
assert len(tag_results) == 2
assert tag_results[0].year == 2020  # sorted by year desc
adv = advanced_search(c, tags=['programming', 'python'])
assert len(adv) == 1
assert adv[0].title == 'Python Guide'
print('search OK')
"

python3 -c "
from libsys.catalog import Catalog
from libsys.members import MemberRegistry
from libsys.loans import LoanManager
from libsys.reports import collection_summary, member_report, popular_books
from libsys.models import Book, BookStatus, Member
c = Catalog()
c.add_book(Book('9780306406157', 'Book A', 'Auth', 2020))
c.add_book(Book('9781234567897', 'Book B', 'Auth', 2021))
r = MemberRegistry()
r.register(Member('M001', 'Alice', 'a@b.com', '2024-01-01'))
lm = LoanManager(c, r)
lm.checkout('9780306406157', 'M001')
summary = collection_summary(c)
assert 'Total: 2 books' in summary
assert 'Checked out: 1' in summary
assert 'Available: 1' in summary
report = member_report(r, lm, 'M001')
assert 'Alice' in report
assert 'Active loans: 1' in report
lm.checkout('9781234567897', 'M001')
lm.return_book('L0002')
lm.checkout('9781234567897', 'M001')
pops = popular_books(lm)
assert pops[0] == ('9781234567897', 2)  # Book B loaned twice
assert pops[1] == ('9780306406157', 1)
print('reports OK')
"
```
