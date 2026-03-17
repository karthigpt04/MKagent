from .models import JobDescription, Resume


def get_sample_job() -> JobDescription:
    return JobDescription(
        title="Senior Python Developer",
        required_skills=["python", "django", "postgresql", "docker", "aws", "git"],
        preferred_skills=["kubernetes", "redis", "celery", "graphql"],
        description="We are looking for an experienced Python developer with expertise in Django, PostgreSQL, and cloud technologies.",
        min_experience_years=5
    )

def get_sample_resumes() -> list[Resume]:
    return [
        # Strong match
        Resume(
            name="Alice Johnson",
            email="alice@example.com",
            skills=["python", "django", "postgresql", "docker", "aws", "git", "kubernetes", "redis", "celery"],
            experience_years=7,
            education="M.S. Computer Science",
            summary="Experienced Python developer with 7 years of experience in Django, PostgreSQL, and cloud technologies."
        ),
        # Good match
        Resume(
            name="Bob Smith",
            email="bob@example.com",
            skills=["python", "django", "postgresql", "docker", "aws", "git"],
            experience_years=5,
            education="B.S. Software Engineering",
            summary="Solid Python developer with experience in web development and cloud platforms."
        ),
        # Weak match
        Resume(
            name="Charlie Brown",
            email="charlie@example.com",
            skills=["python", "django", "postgresql"],
            experience_years=2,
            education="B.A. Computer Science",
            summary="Beginner Python developer with basic knowledge of web frameworks."
        ),
        # No match
        Resume(
            name="David Wilson",
            email="david@example.com",
            skills=["java", "spring", "oracle", "junit"],
            experience_years=10,
            education="M.S. Computer Engineering",
            summary="Senior Java developer with extensive experience in enterprise applications."
        ),
        # Partial match
        Resume(
            name="Eva Green",
            email="eva@example.com",
            skills=["python", "django", "postgresql", "docker", "aws", "git"],
            experience_years=3,
            education="B.S. Information Technology",
            summary="Python developer with experience in web development and DevOps practices."
        )
    ]
