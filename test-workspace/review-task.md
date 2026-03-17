# Task: Analyze the snake_game/ codebase and produce a code review

Analyze every file in the `snake_game/` directory and produce a file called `REVIEW.md` in the workspace root.

## Required Content in REVIEW.md

### 1. Bugs and Edge Cases
- Read every `.py` file in `snake_game/`
- List all bugs, logic errors, or unhandled edge cases you find
- For each issue, specify the file and line, what the problem is, and why it matters

### 2. Suggested Improvements
- Rank improvements by priority (High / Medium / Low)
- Include code quality, performance, and usability suggestions

### 3. Dependency Graph
- Show which modules import which other modules
- Use a text-based diagram (e.g. arrows like `main.py -> game.py -> snake.py`)

## Verification

```bash
test -f REVIEW.md && echo "REVIEW.md exists" || echo "MISSING"
python3 -c "
content = open('REVIEW.md').read()
sections = ['Bugs', 'Improvement', 'Dependency']
found = sum(1 for s in sections if s.lower() in content.lower())
print(f'Sections found: {found}/3')
assert found >= 3, 'Missing sections'
print('REVIEW.md structure OK')
"
```

## Done Criteria
- `REVIEW.md` exists in the workspace root
- Contains all three required sections with substantive content
- Each bug/edge case references a specific file
- Dependency graph covers all 8 modules in snake_game/
