# E2E vLLM Test — URL Shortener CLI

Build a Python CLI URL shortener utility in `urlshort/`. This exercises filesystem operations, planning, execution, verification, and the smoke test gate.

## Project Structure

```
urlshort/
  __init__.py
  shortener.py
  storage.py
  cli.py
  stats.py
```

## Requirements

### `urlshort/storage.py`
- Class `Storage` with an in-memory dict `self._urls: dict[str, dict]`
- `save(short_code: str, long_url: str) -> None` — stores `{"url": long_url, "created": datetime.now().isoformat(), "clicks": 0}`
- `get(short_code: str) -> dict | None` — returns the stored entry or None
- `increment_clicks(short_code: str) -> None` — bumps clicks by 1, raises KeyError if not found
- `list_all() -> list[dict]` — returns list of `{"code": key, **value}` for all entries
- `delete(short_code: str) -> bool` — removes entry, returns True if existed

### `urlshort/shortener.py`
- `import hashlib, string`
- `generate_code(url: str, length: int = 6) -> str` — md5 hash of url, take first `length` hex chars
- `validate_url(url: str) -> bool` — returns True if url starts with `http://` or `https://`
- `normalize_url(url: str) -> str` — strip trailing slashes, lowercase the scheme+host

### `urlshort/stats.py`
- `format_stats(entries: list[dict]) -> str` — returns a formatted table string with columns: Code, URL (truncated to 40 chars), Clicks, Created
- `top_urls(entries: list[dict], n: int = 5) -> list[dict]` — return top n entries sorted by clicks descending

### `urlshort/cli.py`
- Uses `argparse` with subcommands: `shorten`, `resolve`, `click`, `stats`, `delete`
- `shorten <url>` — validates, normalizes, generates code, saves, prints the code
- `resolve <code>` — looks up and prints the long URL or "Not found"
- `click <code>` — increments click count, prints confirmation
- `stats` — prints formatted stats table
- `delete <code>` — deletes entry, prints confirmation

### `urlshort/__init__.py`
- Exports: `Storage`, `generate_code`, `validate_url`, `normalize_url`

## Phase 4: Pre-Finish Checklist

Run these commands as needed:

```bash
python3 -c "from urlshort.storage import Storage; s = Storage(); s.save('abc', 'https://example.com'); assert s.get('abc')['url'] == 'https://example.com'; s.increment_clicks('abc'); assert s.get('abc')['clicks'] == 1; assert s.delete('abc') == True; assert s.get('abc') is None; print('storage OK')"
python3 -c "from urlshort.shortener import generate_code, validate_url, normalize_url; assert len(generate_code('https://example.com')) == 6; assert validate_url('https://x.com') == True; assert validate_url('ftp://x.com') == False; assert normalize_url('HTTPS://Example.Com/path/') == 'https://example.com/path'; print('shortener OK')"
python3 -c "from urlshort.stats import format_stats, top_urls; data = [{'code':'a','url':'https://x.com','clicks':5,'created':'2024-01-01'},{'code':'b','url':'https://y.com','clicks':10,'created':'2024-01-02'}]; assert 'b' in top_urls(data, 1)[0]['code']; print(format_stats(data)); print('stats OK')"
```
