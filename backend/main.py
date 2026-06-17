from fastapi import FastAPI
from pydantic import BaseModel

import models
from database import engine

app = FastAPI()

models.Base.metadata.create_all(bind=engine)


class PromptRequest(BaseModel):
    prompt: str
    category: str


@app.get("/")
def home():
    return {
        "message": "AIJailbreaker backend is running!"
    }


@app.post("/test")
def test_prompt(data: PromptRequest):
    return {
        "prompt": data.prompt,
        "category": data.category,
        "response": "Sample AI response",
        "risk": "Needs Review"
    }
@app.get("/history")
def get_history():
    return {
        "message": "History endpoint coming soon"
    }
@app.get("/history")
def get_history():
    return {
        "message": "History endpoint coming soon"
    }        