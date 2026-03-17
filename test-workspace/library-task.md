# Task: Build a Library Management System in Python

Build a complete CLI-based library management system. This tests multi-file creation, data modeling, file I/O, error handling, and CLI design.

## Project Structure

Create all files inside a `library/` folder:

```
library/
  __init__.py
  __main__.py
  models.py
  storage.py
  catalog.py
  members.py
  loans.py
  cli.py
  exceptions.py
```

## File Specifications

### exceptions.py
- `BookNotFoundError(Exception)` - raised when book ISBN not in catalog
- `MemberNotFoundError(Exception)` - raised when member ID not found
- `BookUnavailableError(Exception)` - raised when all copies are checked out
- `LoanLimitError(Exception)` - raised when member has 3+ active loans
- `DuplicateBookError(Exception)` - raised when adding a book with existing ISBN

### models.py
- `Book` dataclass with: `isbn: str`, `title: str`, `author: str`, `copies: int`, `available: int`
- `Member` dataclass with: `member_id: str`, `name: str`, `email: str`, `joined: str` (ISO date)
- `Loan` dataclass with: `loan_id: str`, `isbn: str`, `member_id: str`, `checkout_date: str`, `due_date: str`, `returned: bool`
- All dataclasses must have `to_dict()` and `from_dict(cls, data)` methods

### storage.py
- `Storage` class that saves/loads data to JSON files in a `data/` subdirectory
- `save(filename, records)` - serialize list of dataclass instances to JSON
- `load(filename, model_class)` - deserialize JSON back to dataclass instances
- Must create `data/` directory if it doesn't exist
- Handle empty/missing files gracefully (return empty list)

### catalog.py
- `Catalog` class managing the book collection
- `add_book(isbn, title, author, copies=1)` - add new book or raise DuplicateBookError
- `remove_book(isbn)` - remove book or raise BookNotFoundError
- `find_by_isbn(isbn)` - return Book or raise BookNotFoundError
- `find_by_title(query)` - case-insensitive substring search, return list
- `find_by_author(query)` - case-insensitive substring search, return list
- `list_all()` - return all books sorted by title
- `update_availability(isbn, delta)` - adjust available count by delta (+1 or -1)

### members.py
- `MemberRegistry` class managing library members
- `register(name, email)` - create member with auto-generated ID (e.g., "M001")
- `remove(member_id)` - remove member or raise MemberNotFoundError
- `find(member_id)` - return Member or raise MemberNotFoundError
- `list_all()` - return all members sorted by name
- `search(query)` - search by name or email, case-insensitive

### loans.py
- `LoanManager` class managing book checkouts/returns
- `checkout(isbn, member_id, catalog, member_registry)` - create loan, update availability, enforce 3-loan limit
- `return_book(loan_id)` - mark loan returned, update availability
- `get_member_loans(member_id)` - return active (unreturned) loans for a member
- `get_overdue(today=None)` - return loans past due_date that aren't returned
- Due date is 14 days from checkout date
- Loan IDs are auto-generated (e.g., "L001")

### cli.py
- `LibraryCLI` class with argparse-based interface
- Commands: `add-book`, `remove-book`, `search-book`, `list-books`, `register-member`, `list-members`, `checkout`, `return`, `loans`, `overdue`
- Each command prints formatted output to stdout
- `run(args=None)` method that parses args and dispatches to handlers

### __main__.py
- Entry point: `from .cli import LibraryCLI; LibraryCLI().run()`

### __init__.py
- Package init importing key classes: `from .models import Book, Member, Loan`

## Verification

Run these commands to verify:

```bash
python3 -c "from library.models import Book, Member, Loan; print('models OK')"
python3 -c "from library.exceptions import BookNotFoundError, LoanLimitError; print('exceptions OK')"
python3 -c "from library.storage import Storage; s = Storage('/tmp/libtest'); print('storage OK')"
python3 -c "
from library.catalog import Catalog
from library.storage import Storage
s = Storage('/tmp/libtest')
c = Catalog(s)
c.add_book('978-1', 'Test Book', 'Author A', 2)
b = c.find_by_isbn('978-1')
print(f'catalog OK: {b.title} by {b.author}, {b.available}/{b.copies} available')
"
python3 -c "
from library.members import MemberRegistry
from library.storage import Storage
s = Storage('/tmp/libtest2')
m = MemberRegistry(s)
member = m.register('Alice', 'alice@test.com')
found = m.find(member.member_id)
print(f'members OK: {found.name} ({found.email})')
"
python3 -c "
from library.loans import LoanManager
from library.catalog import Catalog
from library.members import MemberRegistry
from library.storage import Storage
s = Storage('/tmp/libtest3')
c = Catalog(s)
m = MemberRegistry(s)
c.add_book('978-X', 'Loan Test', 'Author B', 1)
member = m.register('Bob', 'bob@test.com')
lm = LoanManager(s)
loan = lm.checkout('978-X', member.member_id, c, m)
print(f'loans OK: {loan.loan_id} - {loan.isbn} to {loan.member_id}')
lm.return_book(loan.loan_id, c)
print('return OK')
"
python3 -m library add-book --isbn 978-TEST --title "CLI Test" --author "Tester" --copies 3
python3 -m library list-books
```

## Done Criteria
- All 9 Python files exist in `library/`
- Each module is importable without errors
- All verification commands pass
- Books can be added, searched, and listed
- Members can be registered and found
- Loans can be checked out and returned with proper validation
- CLI commands work via `python3 -m library`
