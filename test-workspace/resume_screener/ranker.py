from .models import ScreeningResult, Resume, JobDescription
from .scorer import SkillMatcher, TextSimilarityScorer, ExperienceScorer
from typing import List

class ResumeRanker:
    def __init__(self, job_description: JobDescription):
        self.job_description = job_description
        self.skill_matcher = SkillMatcher()
        self.text_scorer = TextSimilarityScorer()
        self.experience_scorer = ExperienceScorer()

    def score_resume(self, resume: Resume) -> ScreeningResult:
        # Calculate skill match score
        matched_skills, missing_skills, skill_score = self.skill_matcher.match_skills(
            resume.skills,
            self.job_description.required_skills,
            self.job_description.preferred_skills
        )

        # Calculate text similarity score
        jd_text = f"{self.job_description.description} {' '.join(self.job_description.required_skills)} {' '.join(self.job_description.preferred_skills)}"
        resume_text = f"{resume.summary} {' '.join(resume.skills)}"
        text_similarity_score = self.text_scorer.score(jd_text, resume_text)

        # Calculate experience score
        experience_score = self.experience_scorer.score(resume.experience_years, self.job_description.min_experience_years)

        # Calculate overall score
        overall_score = (skill_score * 0.5) + (text_similarity_score * 0.3) + (experience_score * 0.2)

        # Determine recommendation
        if overall_score >= 0.75:
            recommendation = "strong_match"
        elif overall_score >= 0.5:
            recommendation = "good_match"
        elif overall_score >= 0.25:
            recommendation = "weak_match"
        else:
            recommendation = "no_match"

        return ScreeningResult(
            resume=resume,
            overall_score=overall_score,
            skill_match_score=skill_score,
            text_similarity_score=text_similarity_score,
            matched_skills=matched_skills,
            missing_skills=missing_skills,
            recommendation=recommendation
        )

    def rank_resumes(self, resumes: List[Resume]) -> List[ScreeningResult]:
        results = [self.score_resume(resume) for resume in resumes]
        return sorted(results, key=lambda x: x.overall_score, reverse=True)
