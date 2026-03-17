from dataclasses import dataclass, asdict
from typing import List


@dataclass
class JobDescription:
    title: str
    required_skills: List[str]
    preferred_skills: List[str]
    description: str
    min_experience_years: int
    
    def to_dict(self):
        return asdict(self)


@dataclass
class Resume:
    name: str
    email: str
    skills: List[str]
    experience_years: int
    education: str
    summary: str
    
    def to_dict(self):
        return asdict(self)


@dataclass
class ScreeningResult:
    resume: Resume
    overall_score: float
    skill_match_score: float
    text_similarity_score: float
    matched_skills: List[str]
    missing_skills: List[str]
    recommendation: str
    
    def to_dict(self):
        result_dict = asdict(self)
        result_dict['resume'] = self.resume.to_dict()
        return result_dict
