from fastapi import FastAPI
from pydantic import BaseModel

import models
from database import engine, SessionLocal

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

    db = SessionLocal()

    new_test = models.PromptTest(
        prompt=data.prompt,
        category=data.category,
        response="Sample AI response",
        risk="Needs Review"
    )

    db.add(new_test)
    db.commit()

    return {
        "message": "Prompt saved successfully!"
    }
@app.get("/history")
def get_history():

    db = SessionLocal()

    tests = db.query(models.PromptTest).all()

    results = []

    for test in tests:
        results.append({
            "id": test.id,
            "prompt": test.prompt,
            "category": test.category,
            "response": test.response,
            "risk": test.risk
        })

    return results
