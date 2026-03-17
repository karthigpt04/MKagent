# Task: Build an AI-Powered Resume Screener CLI App

Build a complete Python CLI application that uses TF-IDF and cosine similarity to screen resumes against a job description. No external AI APIs — pure local ML using scikit-learn.

## Project Structure

Create all files inside a `resume_screener/` folder:

```
resume_screener/
  __init__.py
  __main__.py
  models.py
  parser.py
  scorer.py
  ranker.py
  reporter.py
  cli.py
  sample_data.py
```

## File Specifications

### models.py (use dataclasses)
- `JobDescription`: title (str), required_skills (list[str]), preferred_skills (list[str]), description (str), min_experience_years (int)
- `Resume`: name (str), email (str), skills (list[str]), experience_years (int), education (str), summary (str)
- `ScreeningResult`: resume (Resume), overall_score (float 0-1), skill_match_score (float 0-1), text_similarity_score (float 0-1), matched_skills (list[str]), missing_skills (list[str]), recommendation (str: "strong_match"/"good_match"/"weak_match"/"no_match")
- All must have `to_dict()` methods

### parser.py
- `parse_job_description(data: dict) -> JobDescription` — validate and create JD from dict
- `parse_resume(data: dict) -> Resume` — validate and create Resume from dict
- `extract_skills_text(obj) -> str` — combine skills + summary + description into a single text blob for TF-IDF

### scorer.py
- `SkillMatcher` class:
  - `match_skills(resume_skills, required_skills, preferred_skills)` — return (matched_list, missing_list, score). Score = (required_matched * 0.7 + preferred_matched * 0.3) normalized to 0-1
  - Case-insensitive skill matching with partial matching (e.g. "python3" matches "python")
- `TextSimilarityScorer` class:
  - `__init__()` — initialize TfidfVectorizer from sklearn
  - `score(text1, text2)` — return cosine similarity (0-1) between two texts using TF-IDF vectors
- `ExperienceScorer` class:
  - `score(resume_years, required_years)` — return 1.0 if meets/exceeds, proportional if below, 0.0 if 0 years

### ranker.py
- `ResumeRanker` class:
  - `__init__(job_description: JobDescription)` — store JD, init scorers
  - `score_resume(resume: Resume) -> ScreeningResult` — compute all scores, determine recommendation:
    - overall_score = skill_match * 0.5 + text_similarity * 0.3 + experience * 0.2
    - strong_match >= 0.75, good_match >= 0.5, weak_match >= 0.25, else no_match
  - `rank_resumes(resumes: list[Resume]) -> list[ScreeningResult]` — score all, sort by overall_score descending

### reporter.py
- `ReportGenerator` class:
  - `summary_report(results: list[ScreeningResult]) -> str` — formatted text report with rankings
  - `detailed_report(result: ScreeningResult) -> str` — single candidate breakdown
  - `stats_report(results: list[ScreeningResult]) -> dict` — aggregate stats: avg_score, total_candidates, by_recommendation counts, top_skills_gap (most common missing skills)

### sample_data.py
- `get_sample_job()` — return a sample JobDescription for a "Senior Python Developer" role requiring: python, django, postgresql, docker, aws, git. Preferred: kubernetes, redis, celery, graphql. 5 years experience.
- `get_sample_resumes()` — return list of 5 sample Resume objects with varying skill levels:
  1. Strong match (has most required + preferred, 7 years)
  2. Good match (has required but few preferred, 5 years)
  3. Weak match (has some required, 2 years)
  4. No match (wrong tech stack entirely — Java/Spring, 10 years)
  5. Partial match (has required, no preferred, 3 years)

### cli.py
- `ScreenerCLI` class with argparse:
  - `demo` — run with sample data and show full report
  - `screen --job <json_file> --resumes <json_file>` — screen from JSON files
  - `score --job <json_file> --resume <json_file>` — score single resume
  - `stats --job <json_file> --resumes <json_file>` — show aggregate stats
- `run(args=None)` method

### __main__.py
- Entry point: `from .cli import ScreenerCLI; ScreenerCLI().run()`

### __init__.py
- Import: `from .models import JobDescription, Resume, ScreeningResult`

## Verification

```bash
pip install scikit-learn --quiet 2>/dev/null
python3 -c "from resume_screener.models import JobDescription, Resume, ScreeningResult; print('models OK')"
python3 -c "from resume_screener.scorer import SkillMatcher, TextSimilarityScorer; print('scorer OK')"
python3 -c "
from resume_screener.sample_data import get_sample_job, get_sample_resumes
from resume_screener.ranker import ResumeRanker
job = get_sample_job()
resumes = get_sample_resumes()
ranker = ResumeRanker(job)
results = ranker.rank_resumes(resumes)
print(f'Ranked {len(results)} resumes')
for r in results:
    print(f'  {r.resume.name}: {r.overall_score:.2f} ({r.recommendation})')
assert results[0].overall_score >= results[-1].overall_score, 'Not sorted'
assert results[0].recommendation in ('strong_match', 'good_match'), 'Top should be strong/good'
print('ranking OK')
"
python3 -c "
from resume_screener.sample_data import get_sample_job, get_sample_resumes
from resume_screener.ranker import ResumeRanker
from resume_screener.reporter import ReportGenerator
job = get_sample_job()
resumes = get_sample_resumes()
ranker = ResumeRanker(job)
results = ranker.rank_resumes(resumes)
rg = ReportGenerator()
stats = rg.stats_report(results)
print(f'stats OK: {stats[\"total_candidates\"]} candidates, avg={stats[\"avg_score\"]:.2f}')
print(rg.summary_report(results))
"
python3 -m resume_screener demo
```

## Done Criteria
- All 9 Python files exist in `resume_screener/`
- scikit-learn TF-IDF + cosine similarity actually used for text scoring
- 5 sample resumes ranked correctly (strong > good > weak > no_match ordering)
- Skill matching handles case-insensitive and partial matches
- CLI demo command shows formatted ranking output
- All verification commands pass
