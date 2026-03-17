# Task: Build a Banking System with Transaction History

Build a complete CLI-based banking system with accounts, transactions, transfers, interest calculation, and audit logging.

## Project Structure

Create all files inside a `bank/` folder:

```
bank/
  __init__.py
  __main__.py
  exceptions.py
  models.py
  storage.py
  accounts.py
  transactions.py
  interest.py
  audit.py
  reports.py
  cli.py
```

## File Specifications

### exceptions.py
- `AccountNotFoundError(Exception)` — account number doesn't exist
- `InsufficientFundsError(Exception)` — withdrawal/transfer exceeds balance
- `DuplicateAccountError(Exception)` — account number already exists
- `InvalidAmountError(Exception)` — amount is zero or negative
- `AccountFrozenError(Exception)` — account is frozen, no transactions allowed
- `TransferError(Exception)` — self-transfer or other transfer failures

### models.py  (use dataclasses)
- `Account`: account_number (str), holder_name (str), balance (float), account_type (str: "checking"/"savings"), created_at (str ISO), frozen (bool, default False)
- `Transaction`: tx_id (str), account_number (str), tx_type (str: "deposit"/"withdrawal"/"transfer_in"/"transfer_out"/"interest"), amount (float), balance_after (float), timestamp (str ISO), description (str)
- `AuditEntry`: entry_id (str), action (str), actor (str: "system"/"user"), details (str), timestamp (str ISO)
- All must have `to_dict()` and `@classmethod from_dict(cls, data)` methods

### storage.py
- `Storage` class with JSON file persistence in `data/` subdirectory
- `save(filename, records)` — serialize list of dataclass instances
- `load(filename, model_class)` — deserialize back to instances
- `backup(filename)` — create timestamped backup copy
- Create `data/` dir if missing, handle empty/missing files

### accounts.py
- `AccountManager` class:
  - `create(holder_name, account_type="checking", initial_deposit=0.0)` — auto-generate account number (e.g. "ACC-0001"), validate initial_deposit >= 0
  - `close(account_number)` — remove account only if balance is 0, raise if not
  - `freeze(account_number)` / `unfreeze(account_number)` — toggle frozen flag
  - `get(account_number)` — return Account or raise AccountNotFoundError
  - `list_all()` — return all accounts sorted by holder_name
  - `search(query)` — case-insensitive search by holder_name or account_number
  - `get_total_deposits()` — sum of all account balances

### transactions.py
- `TransactionEngine` class:
  - `deposit(account_number, amount, description="")` — validate amount > 0, check not frozen, update balance, record transaction
  - `withdraw(account_number, amount, description="")` — validate amount > 0, check not frozen, check sufficient funds, update balance, record transaction
  - `transfer(from_account, to_account, amount, description="")` — validate both accounts exist, not same account, from not frozen, sufficient funds. Create two transactions (transfer_out + transfer_in)
  - `get_history(account_number, limit=None)` — return transactions sorted by timestamp desc
  - `get_statement(account_number, start_date=None, end_date=None)` — filter transactions by date range
  - Auto-generate tx_id (e.g. "TX-00001")

### interest.py
- `InterestCalculator` class:
  - `apply_monthly_interest(account_manager, transaction_engine)` — apply interest only to savings accounts: 0.5% monthly rate
  - `calculate_interest(account)` — return interest amount for one month
  - `get_interest_history(account_number, transaction_engine)` — return only interest-type transactions

### audit.py
- `AuditLog` class:
  - `log(action, details, actor="system")` — create and persist audit entry
  - `get_log(limit=50)` — return recent entries, newest first
  - `search_log(query)` — case-insensitive search in action or details
  - `get_log_by_date(start_date, end_date)` — filter by date range
  - Auto-generate entry_id (e.g. "AUD-00001")

### reports.py
- `ReportGenerator` class:
  - `account_summary(account_manager)` — return dict with total_accounts, total_balance, by_type counts
  - `daily_transactions(transaction_engine, date=None)` — transactions for a specific date (default today)
  - `top_accounts(account_manager, n=5)` — top N accounts by balance
  - `format_report(title, data)` — format dict/list as printable table string

### cli.py
- `BankCLI` class with argparse subcommands:
  - `open-account`, `close-account`, `freeze-account`, `unfreeze-account`
  - `deposit`, `withdraw`, `transfer`
  - `balance`, `history`, `statement`
  - `apply-interest`
  - `report` (with --type: summary/daily/top)
  - `audit-log`
  - `search-accounts`
- `run(args=None)` method

### __main__.py
- Entry point: `from .cli import BankCLI; BankCLI().run()`

### __init__.py
- Import key classes: `from .models import Account, Transaction, AuditEntry`

## Verification

```bash
python3 -c "from bank.models import Account, Transaction, AuditEntry; print('models OK')"
python3 -c "from bank.exceptions import InsufficientFundsError, AccountFrozenError; print('exceptions OK')"
python3 -c "
from bank.storage import Storage
s = Storage('/tmp/banktest')
print('storage OK')
"
python3 -c "
from bank.accounts import AccountManager
from bank.storage import Storage
s = Storage('/tmp/banktest')
am = AccountManager(s)
acc = am.create('Alice Smith', 'savings', 1000.0)
print(f'account OK: {acc.account_number} {acc.holder_name} bal={acc.balance}')
found = am.get(acc.account_number)
print(f'get OK: {found.holder_name}')
results = am.search('alice')
print(f'search OK: found {len(results)}')
"
python3 -c "
from bank.accounts import AccountManager
from bank.transactions import TransactionEngine
from bank.storage import Storage
s = Storage('/tmp/banktest2')
am = AccountManager(s)
te = TransactionEngine(s, am)
acc1 = am.create('Bob', 'checking', 500.0)
acc2 = am.create('Carol', 'checking', 300.0)
te.deposit(acc1.account_number, 200.0, 'Paycheck')
te.withdraw(acc1.account_number, 50.0, 'Coffee')
te.transfer(acc1.account_number, acc2.account_number, 100.0, 'Rent split')
a1 = am.get(acc1.account_number)
a2 = am.get(acc2.account_number)
print(f'Bob bal={a1.balance} Carol bal={a2.balance}')
history = te.get_history(acc1.account_number)
print(f'history OK: {len(history)} transactions')
"
python3 -c "
from bank.accounts import AccountManager
from bank.transactions import TransactionEngine
from bank.interest import InterestCalculator
from bank.storage import Storage
s = Storage('/tmp/banktest3')
am = AccountManager(s)
te = TransactionEngine(s, am)
acc = am.create('Dave', 'savings', 10000.0)
ic = InterestCalculator()
ic.apply_monthly_interest(am, te)
updated = am.get(acc.account_number)
print(f'interest OK: was 10000.0, now {updated.balance}')
"
python3 -m bank open-account --name "Test User" --type checking --deposit 500
python3 -m bank deposit --account ACC-0001 --amount 100 --desc "Test deposit"
python3 -m bank balance --account ACC-0001
python3 -m bank report --type summary
```

## Done Criteria
- All 11 Python files exist in `bank/`
- Each module is importable without errors
- All verification commands pass
- Accounts can be created, frozen, closed
- Deposits, withdrawals, and transfers work with proper validation
- Interest applies only to savings accounts
- Audit log records actions
- CLI commands work via `python3 -m bank`
- Reports generate correctly
