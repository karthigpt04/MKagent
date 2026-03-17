from typing import List, Dict
from .models import ScreeningResult

class ReportGenerator:
    def summary_report(self, results: List[ScreeningResult]) -> str:
        report = "Resume Screening Results\n" + "="*50 + "\n\n"
        for i, result in enumerate(results, 1):
            report += f"{i}. {result.resume.name} - Overall Score: {result.overall_score:.2f} ({result.recommendation})\n"
            report += f"   Matched Skills: {', '.join(result.matched_skills)}\n"
            if result.missing_skills:
                report += f"   Missing Skills: {', '.join(result.missing_skills)}\n"
            report += "\n"
        return report

    def detailed_report(self, result: ScreeningResult) -> str:
        report = f"Detailed Analysis for {result.resume.name}\n"
        report += "="*50 + "\n"
        report += f"Overall Score: {result.overall_score:.2f}\n"
        report += f"Skill Match Score: {result.skill_match_score:.2f}\n"
        report += f"Text Similarity Score: {result.text_similarity_score:.2f}\n"
        report += f"Recommendation: {result.recommendation}\n\n"
        report += f"Matched Skills: {', '.join(result.matched_skills)}\n"
        report += f"Missing Skills: {', '.join(result.missing_skills)}\n\n"
        return report

    def stats_report(self, results: List[ScreeningResult]) -> Dict:
        if not results:
            return {}
        
        total_candidates = len(results)
        avg_score = sum(r.overall_score for r in results) / total_candidates
        
        recommendation_counts = {
            "strong_match": 0,
            "good_match": 0,
            "weak_match": 0,
            "no_match": 0
        }
        
        for result in results:
            recommendation_counts[result.recommendation] += 1
        
        # Find most common missing skills
        all_missing = []
        for result in results:
            all_missing.extend(result.missing_skills)
        
        if all_missing:
            missing_skill_counts = {}
            for skill in all_missing:
                missing_skill_counts[skill] = missing_skill_counts.get(skill, 0) + 1
            top_skills_gap = sorted(missing_skill_counts.items(), key=lambda x: x[1], reverse=True)[:3]
        else:
            top_skills_gap = []
        
        return {
            "total_candidates": total_candidates,
            "average_score": avg_score,
            "by_recommendation": recommendation_counts,
            "top_skills_gap": top_skills_gap
        }
