from typing import Dict, Any
from .models import JobDescription, Resume

def parse_job_description(data: Dict[str, Any]) -> JobDescription:
    return JobDescription(
        title=data['title'],
        required_skills=data['required_skills'],
        preferred_skills=data['preferred_skills'],
        description=data['description'],
        min_experience_years=data['min_experience_years']
    )

def parse_resume(data: Dict[str, Any]) -> Resume:
    return Resume(
        name=data['name'],
        email=data['email'],
        skills=data['skills'],
        experience_years=data['experience_years'],
        education=data['education'],
        summary=data['summary']
    )

def extract_skills_text(obj) -> str:
    if hasattr(obj, 'skills'):
        skills_text = ' '.join(obj.skills)
    else:
        skills_text = ''
    
    if hasattr(obj, 'summary'):
        summary_text = obj.summary
    else:
        summary_text = ''
        
    if hasattr(obj, 'description'):
        description_text = obj.description
    else:
        description_text = ''
        
    return f'{skills_text} {summary_text} {description_text}'
