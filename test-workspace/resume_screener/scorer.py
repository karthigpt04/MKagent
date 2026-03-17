from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
import numpy as np
from typing import List, Tuple

class SkillMatcher:
    @staticmethod
    def match_skills(resume_skills: List[str], required_skills: List[str], preferred_skills: List[str]) -> Tuple[List[str], List[str], float]:
        """
        Match resume skills against required and preferred skills.
        Returns: (matched_skills, missing_skills, score)
        """
        # Normalize skills to lowercase for case-insensitive matching
        resume_skills_lower = [s.lower() for s in resume_skills]
        required_skills_lower = [s.lower() for s in required_skills]
        preferred_skills_lower = [s.lower() for s in preferred_skills]
        
        matched_required = []
        matched_preferred = []
        missing_required = []
        
        # Check required skills
        for req_skill in required_skills_lower:
            found = False
            for res_skill in resume_skills_lower:
                if req_skill in res_skill or res_skill in req_skill:
                    matched_required.append(req_skill)
                    found = True
                    break
            if not found:
                missing_required.append(req_skill)
        
        # Check preferred skills
        for pref_skill in preferred_skills_lower:
            found = False
            for res_skill in resume_skills_lower:
                if pref_skill in res_skill or res_skill in pref_skill:
                    matched_preferred.append(pref_skill)
                    found = True
                    break
        
        # Calculate score
        total_required = len(required_skills)
        total_preferred = len(preferred_skills)
        
        if total_required == 0 and total_preferred == 0:
            score = 1.0
        else:
            # Weight required skills more heavily (70% vs 30%)
            required_score = len(matched_required) / total_required if total_required > 0 else 0
            preferred_score = len(matched_preferred) / total_preferred if total_preferred > 0 else 0
            score = required_score * 0.7 + preferred_score * 0.3
        
        matched_skills = matched_required + matched_preferred
        missing_skills = missing_required
        
        return matched_skills, missing_skills, score

class TextSimilarityScorer:
    def __init__(self):
        self.vectorizer = TfidfVectorizer()
        
    def score(self, text1: str, text2: str) -> float:
        """
        Calculate cosine similarity between two texts using TF-IDF vectors.
        Returns: similarity score between 0 and 1
        """
        # Fit and transform the texts
        tfidf_matrix = self.vectorizer.fit_transform([text1, text2])
        
        # Calculate cosine similarity
        similarity = cosine_similarity(tfidf_matrix[0:1], tfidf_matrix[1:2])[0][0]
        
        return similarity

class ExperienceScorer:
    @staticmethod
    def score(resume_years: int, required_years: int) -> float:
        """
        Score experience based on years.
        Returns: 1.0 if meets/exceeds requirement, proportional if below, 0.0 if 0 years
        """
        if required_years == 0:
            return 1.0
        
        if resume_years >= required_years:
            return 1.0
        
        # Proportional scoring
        return resume_years / required_years