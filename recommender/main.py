"""Entry point: uvicorn main:app --reload --port 8000"""

from rec.api import create_app

app = create_app()
