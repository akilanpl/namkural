import json
import re

from ..config import LOCALES, CloudConfig
from .limits import CloudError, post, require_success

URL = "https://api.sarvam.ai/speech-to-text"
DOMAIN_TERMS = ("ANC", "PHC", "CHC", "TT injection", "iron tablet", "BCG", "OPV", "follow-up",
                "newborn", "Anganwadi", "sub centre", "DOTS")
SCRIPTS = {"ta": r"[\u0b80-\u0bff]", "hi": r"[\u0900-\u097f]", "en": r"^[A-Za-z ]+$"}


def keyterms(people, language: str) -> list[str]:
    aliases = [alias for person in people for alias in person["aliases"]]
    first = [alias for alias in aliases if re.search(SCRIPTS[language], alias)]
    remaining = [name for person in people for name in (person["name"], *person["aliases"], person["husband_name"])]
    return list(dict.fromkeys(term for term in (*first, *remaining, *DOMAIN_TERMS) if term and len(term) <= 64))[:50]


async def transcribe(client, config: CloudConfig, audio: tuple, language: str, terms: list[str]):
    response = await post(
        client, URL, config.stt_timeout, headers={"api-subscription-key": config.sarvam_key},
        files={"file": audio}, data={"model": config.stt_model, "mode": "codemix",
        "language_code": LOCALES[language], "keyterms": json.dumps(terms, ensure_ascii=False)},
    )
    require_success(response)
    try:
        data = response.json()
        transcript, code = data["transcript"], data.get("language_code")
        if isinstance(transcript, str) and (code is None or isinstance(code, str)):
            return {"transcript": transcript, "language_code": code, "engine": "sarvam"}
    except (ValueError, TypeError, KeyError, AttributeError):
        pass
    raise CloudError("upstream_error", 502)
