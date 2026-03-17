import argparse
import json
from typing import List
from .models import JobDescription, Resume
from .parser import parse_job_description, parse_resume
from .ranker import ResumeRanker
from .reporter import ReportGenerator
from .sample_data import get_sample_job, get_sample_resumes

class ScreenerCLI:
    def __init__(self):
        self.parser = argparse.ArgumentParser(description='AI-Powered Resume Screener')
        self.subparsers = self.parser.add_subparsers(dest='command', help='Available commands')
        
        # Demo command
        demo_parser = self.subparsers.add_parser('demo', help='Run with sample data')
        
        # Screen command
        screen_parser = self.subparsers.add_parser('screen', help='Screen resumes against job description')
        screen_parser.add_argument('--job', required=True, help='JSON file containing job description')
        screen_parser.add_argument('--resumes', required=True, help='JSON file containing resumes')
        
        # Score command
        score_parser = self.subparsers.add_parser('score', help='Score a single resume')
        score_parser.add_argument('--job', required=True, help='JSON file containing job description')
        score_parser.add_argument('--resume', required=True, help='JSON file containing resume')
        
        # Stats command
        stats_parser = self.subparsers.add_parser('stats', help='Show aggregate statistics')
        stats_parser.add_argument('--job', required=True, help='JSON file containing job description')
        stats_parser.add_argument('--resumes', required=True, help='JSON file containing resumes')
    
    def demo(self):
        # Get sample data
        job = get_sample_job()
        resumes = get_sample_resumes()
        
        # Process
        ranker = ResumeRanker(job)
        results = ranker.rank_resumes(resumes)
        
        # Report
        reporter = ReportGenerator()
        print(reporter.summary_report(results))
        
    def screen(self, job_file: str, resumes_file: str):
        # Load data
        with open(job_file, 'r') as f:
            job_data = json.load(f)
        with open(resumes_file, 'r') as f:
            resumes_data = json.load(f)
        
        # Parse
        job = parse_job_description(job_data)
        resumes = [parse_resume(r) for r in resumes_data]
        
        # Process
        ranker = ResumeRanker(job)
        results = ranker.rank_resumes(resumes)
        
        # Report
        reporter = ReportGenerator()
        print(reporter.summary_report(results))
        
    def score(self, job_file: str, resume_file: str):
        # Load data
        with open(job_file, 'r') as f:
            job_data = json.load(f)
        with open(resume_file, 'r') as f:
            resume_data = json.load(f)
        
        # Parse
        job = parse_job_description(job_data)
        resume = parse_resume(resume_data)
        
        # Process
        ranker = ResumeRanker(job)
        result = ranker.score_resume(resume)
        
        # Report
        reporter = ReportGenerator()
        print(reporter.detailed_report(result))
        
    def stats(self, job_file: str, resumes_file: str):
        # Load data
        with open(job_file, 'r') as f:
            job_data = json.load(f)
        with open(resumes_file, 'r') as f:
            resumes_data = json.load(f)
        
        # Parse
        job = parse_job_description(job_data)
        resumes = [parse_resume(r) for r in resumes_data]
        
        # Process
        ranker = ResumeRanker(job)
        results = ranker.rank_resumes(resumes)
        
        # Report
        reporter = ReportGenerator()
        stats = reporter.stats_report(results)
        print(json.dumps(stats, indent=2))
        
    def run(self, args=None):
        parsed_args = self.parser.parse_args(args)
        
        if parsed_args.command == 'demo':
            self.demo()
        elif parsed_args.command == 'screen':
            self.screen(parsed_args.job, parsed_args.resumes)
        elif parsed_args.command == 'score':
            self.score(parsed_args.job, parsed_args.resume)
        elif parsed_args.command == 'stats':
            self.stats(parsed_args.job, parsed_args.resumes)
        else:
            self.parser.print_help()
