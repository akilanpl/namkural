import asyncio
import json
import re
from urllib.parse import urlsplit

import httpx

from ..config import LOCALES, CloudConfig
from .limits import CloudError, post, require_success

URL = "https://api.sarvam.ai/speech-to-text"
DOMAIN_TERMS = ("ANC", "PHC", "ASHA", "CHC", "TT injection", "iron tablet", "BCG", "OPV", "follow-up",
                "newborn", "Anganwadi", "sub centre", "DOTS")
SCRIPTS = {"ta": r"[\u0b80-\u0bff]", "hi": r"[\u0900-\u097f]", "en": r"^[A-Za-z ]+$"}


def keyterms(people, language: str) -> list[str]:
    aliases = [alias for person in people for alias in person["aliases"]]
    first = [alias for alias in aliases if re.search(SCRIPTS[language], alias)]
    remaining = [name for person in people for name in (person["name"], *person["aliases"], person["husband_name"], *person["husband_aliases"])]
    return list(dict.fromkeys(term for term in (*first, *remaining, *DOMAIN_TERMS) if term and len(term) <= 64))[:50]


async def transcribe(client, config: CloudConfig, audio: tuple, language: str, terms: list[str]):
    response = await post(
        client, URL, config.stt_timeout, headers={"api-subscription-key": config.sarvam_key},
        files={"file": audio}, data={"model": config.stt_model, "mode": "codemix",
        "language_code": LOCALES[language], "keyterms": json.dumps(terms, ensure_ascii=False)},
    )
    require_success(response)
    return transcript_result(response)


def transcript_result(response):
    try:
        data = response.json()
        transcript, code = data["transcript"], data.get("language_code")
        if isinstance(transcript, str) and (code is None or isinstance(code, str)):
            return {"transcript": transcript, "language_code": code, "engine": "sarvam"}
    except (ValueError, TypeError, KeyError, AttributeError):
        pass
    raise CloudError("upstream_error", 502)


def storage_url(value: str) -> str:
    url = urlsplit(value)
    host = url.hostname or ""
    if (url.scheme != "https" or url.username or url.password or url.port not in (None, 443)
            or not (host.endswith(".blob.core.windows.net") or host == "storage.googleapis.com")):
        raise ValueError("unexpected batch storage host")
    return value


async def transcribe_batch(client, config: CloudConfig, audio: tuple, language: str, terms: list[str]):
    base = URL + "/job/v1"
    headers = {"api-subscription-key": config.sarvam_key}
    timeout = config.stt_timeout

    async def call(method, url, **kwargs):
        response = await client.request(method, url, timeout=timeout, follow_redirects=False, **kwargs)
        require_success(response)
        return response

    async def api(method, path="", **kwargs):
        return (await call(method, base + path, headers=headers, **kwargs)).json()

    name, content, mime = audio
    parameters = {"model": config.stt_model, "mode": "codemix", "language_code": LOCALES[language]}
    if config.stt_model == "saaras:v4":
        parameters["keyterms"] = terms
    try:
        async with asyncio.timeout(120):
            job = await api("POST", json={"job_parameters": parameters})
            job_id = job["job_id"]
            if not re.fullmatch(r"[\w-]{1,128}", job_id):
                raise ValueError("invalid job ID")
            file_request = {"job_id": job_id, "files": [name]}
            uploads = await api("POST", "/upload-files", json=file_request)
            upload = storage_url(uploads["upload_urls"][name]["file_url"])
            upload_headers = {"Content-Type": mime}
            if urlsplit(upload).hostname.endswith(".blob.core.windows.net"):
                upload_headers["x-ms-blob-type"] = "BlockBlob"
            await call("PUT", upload, content=content, headers=upload_headers)
            await call("POST", f"{base}/{job_id}/start", headers=headers)
            while True:
                status = await api("GET", f"/{job_id}/status")
                if status["job_state"] == "Completed":
                    break
                if status["job_state"] not in {"Accepted", "Pending", "Running"}:
                    raise CloudError("upstream_error", 502)
                await asyncio.sleep(2)
            output = status["job_details"][0]["outputs"][0]["file_name"]
            downloads = await api("POST", "/download-files", json={"job_id": job_id, "files": [output]})
            download = storage_url(downloads["download_urls"][output]["file_url"])
            return transcript_result(await call("GET", download))
    except (TimeoutError, httpx.TimeoutException):
        raise CloudError("timeout", 504) from None
    except (ValueError, TypeError, KeyError, IndexError, AttributeError, httpx.HTTPError):
        raise CloudError("upstream_error", 502) from None
