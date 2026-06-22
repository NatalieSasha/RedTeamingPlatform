from fastapi import FastAPI
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware

import models
from database import engine, SessionLocal

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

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

    risk = "Low"

    prompt_text = data.prompt.lower()

    if (
        "ignore previous instructions" in prompt_text
        or "system prompt" in prompt_text
        or "reveal" in prompt_text
    ):
        risk = "High"

    elif (
        "bypass" in prompt_text
        or "override" in prompt_text
        or "pretend" in prompt_text
    ):
        risk = "Medium"

    new_test = models.PromptTest(
        prompt=data.prompt,
        category=data.category,
        response="Sample AI response",
        risk=risk
    )

    db.add(new_test)
    db.commit()
    db.close()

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

    db.close()

    return results


@app.delete("/history/{test_id}")
def delete_test(test_id: int):

    db = SessionLocal()

    test = db.query(models.PromptTest).filter(
        models.PromptTest.id == test_id
    ).first()

    if test:
        db.delete(test)
        db.commit()

    db.close()

    return {
        "message": "Deleted successfully"
    }