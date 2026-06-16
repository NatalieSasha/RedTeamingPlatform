from sqlalchemy import Column, Integer, String, Text

from database import Base


class PromptTest(Base):
    __tablename__ = "prompt_tests"

    id = Column(Integer, primary_key=True, index=True)

    prompt = Column(Text)
    category = Column(String)

    response = Column(Text)

    risk = Column(String)