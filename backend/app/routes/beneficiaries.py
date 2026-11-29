from fastapi import APIRouter, Request

from ..db import list_beneficiaries, request_connection

router = APIRouter()


@router.get("/beneficiaries")
def beneficiaries(request: Request):
    with request_connection(request) as conn:
        return list_beneficiaries(conn)
