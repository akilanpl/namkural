from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

Category = Literal["pregnant", "newborn", "child", "tb", "other"]
Activity = Literal["anc_visit", "immunisation", "follow_up", "awareness", "referral", "counselling"]
Service = Literal[
    "iron_tablet", "folic_acid", "calcium", "tt_injection", "bcg", "opv",
    "pentavalent", "mr_vaccine", "vitamin_a", "ors", "bp_check", "weight_check",
    "tb_medicine",
]
DangerSign = Literal["bleeding", "convulsions", "severe_headache", "no_fetal_movement", "newborn_fever"]
Place = Literal["PHC", "CHC", "SubCentre", "Anganwadi", "Hospital"]
Language = Literal["ta", "hi", "en"]
FOLLOW_UP_ACTIVITIES = ("anc_visit", "immunisation", "follow_up")


class Candidate(BaseModel):
    id: int
    name: str
    husband_name: str | None
    village: str | None
    category: Category


class FieldEvidence(BaseModel):
    text: str
    kind: Literal["explicit", "normalized"]


class VisitDraft(BaseModel):
    beneficiary_id: int | None
    beneficiary_name: str | None
    category: Category | None
    gestation_or_age_months: int | None
    activity: Activity | None
    services_given: list[Service]
    danger_signs: list[DangerSign]
    visit_date: date
    next_visit_date: date | None
    next_visit_place: Place | None
    field_confidence: dict[str, float]
    missing: list[str]
    ambiguous: dict[str, list[Candidate]]
    source_text: str
    beneficiary_mention: str | None = None
    field_evidence: dict[str, FieldEvidence] = Field(default_factory=dict)
    field_provenance: dict[str, Literal["rules", "groq", "user_corrected", "register"]] = Field(default_factory=dict)
    field_conflicts: list[str] = Field(default_factory=list)


class ExtractResult(BaseModel):
    drafts: list[VisitDraft]
    warnings: list[str]


CorrectionField = Literal["beneficiary", "category", "gestation_or_age_months", "activity", "next_visit_date"]
AskingField = Literal[CorrectionField, "confirm", "correction_field"]


class DialogueResult(ExtractResult):
    intent: Literal["record_visit", "answer", "confirm_yes", "confirm_no", "command", "unknown"]
    command: Literal["stop", "back", "repeat", "cancel"] | None = None
    correction_field: CorrectionField | None = None
    answered: bool = False


class CreateBeneficiary(BaseModel):
    name: str
    category: str
    village: str | None = None


class VisitRequest(BaseModel):
    idempotency_key: str = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    beneficiary_id: int | None = None
    create_beneficiary: CreateBeneficiary | None = None
    visit_date: date | None = None
    category: str | None = None
    activity: str | None = None
    services_given: list[str] = Field(default_factory=list)
    danger_signs: list[str] = Field(default_factory=list)
    gestation_or_age_months: int | None = None
    next_visit_date: date | None = None
    next_visit_place: str | None = None
    transcript: str | None = None
    language: str | None = None
    today: date | None = None
    now: datetime | None = None
    confirmation_token: str | None = Field(default=None, max_length=128)


class DialogueContext(BaseModel):
    draft: VisitDraft
    asking_field: AskingField | None = None
    final_visit: VisitRequest | None = None


class InterpretRequest(BaseModel):
    transcript: str = Field(max_length=2000)
    language: Language
    today: date | None = None
    context: DialogueContext | None = None
    explicit_identity: bool = False
    transcript_corrected: bool = False
    care_actions: bool = False
