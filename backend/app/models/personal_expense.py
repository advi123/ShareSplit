from datetime import datetime
from sqlalchemy import Column, String, DateTime, ForeignKey, Numeric
from app.core.database import Base


class PersonalExpense(Base):
    __tablename__ = "personal_expenses"

    id = Column(String, primary_key=True, index=True)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    date = Column(String, nullable=False, index=True)  # "YYYY-MM-DD"
    description = Column(String, nullable=False)
    category = Column(String, nullable=False, default="Other")
    amount = Column(Numeric(precision=10, scale=2), nullable=False)
    notes = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
