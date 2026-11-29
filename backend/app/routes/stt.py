import logging
from typing import get_args

import httpx
from fastapi import APIRouter, Depends, Request
from python_multipart import MultipartParser
from python_multipart.exceptions import MultipartParseError
from python_multipart.multipart import parse_options_header

from ..config import CloudConfig
from ..db import list_beneficiaries, request_connection
from ..models import Language
from ..providers.limits import CloudError, outbound_client, reserve
from ..providers.recorded_audio import webm_duration_ms
from ..providers.sarvam_stt import keyterms, transcribe, transcribe_batch

router = APIRouter()
MAX_AUDIO = 2 * 1024 * 1024


async def parse_upload(request: Request, max_audio: int):
    media_type, options = parse_options_header(request.headers.get("content-type", ""))
    boundary = options.get(b"boundary")
    if media_type != b"multipart/form-data" or not boundary or len(boundary) > 70:
        raise CloudError("invalid_upload", 422)

    fields = {}
    header_name = bytearray()
    header_value = bytearray()
    headers = {}
    data = bytearray()
    field = b""
    filename = b""
    complete = False

    def begin():
        headers.clear()
        data.clear()

    def extend(target, chunk, start, end):
        target.extend(chunk[start:end])

    def header_end():
        headers[bytes(header_name).lower()] = bytes(header_value)
        header_name.clear()
        header_value.clear()

    def headers_end():
        nonlocal field, filename
        disposition, parameters = parse_options_header(headers.get(b"content-disposition", b""))
        field = parameters.get(b"name", b"") if disposition == b"form-data" else b""
        filename = parameters.get(b"filename", b"")

    def part_data(chunk, start, end):
        if field not in (b"file", b"language"):
            return
        if len(data) + end - start > (max_audio if field == b"file" else 8):
            raise CloudError("too_large", 413) if field == b"file" else CloudError("invalid_upload", 422)
        extend(data, chunk, start, end)

    def part_end():
        if field in fields:
            raise CloudError("invalid_upload", 422)
        if field == b"file":
            fields[field] = (filename.decode("utf-8", errors="replace"), bytes(data),
                             headers.get(b"content-type", b"application/octet-stream").decode("latin1"))
        elif field == b"language":
            fields[field] = data.decode("utf-8", errors="replace")

    def end():
        nonlocal complete
        complete = True

    parser = MultipartParser(boundary, {
        "on_part_begin": begin, "on_header_field": lambda *args: extend(header_name, *args),
        "on_header_value": lambda *args: extend(header_value, *args), "on_header_end": header_end,
        "on_headers_finished": headers_end, "on_part_data": part_data, "on_part_end": part_end, "on_end": end,
    })
    # The parser's diagnostic messages can include byte values from malformed uploads.
    parser.logger = logging.Logger(__name__, level=logging.CRITICAL + 1)
    received = 0
    try:
        async for chunk in request.stream():
            received += len(chunk)
            if received > max_audio + 16384:
                raise CloudError("too_large", 413)
            parser.write(chunk)
        parser.finalize()
    except MultipartParseError:
        raise CloudError("invalid_upload", 422) from None
    if not complete or b"file" not in fields or fields.get(b"language") not in get_args(Language):
        raise CloudError("invalid_upload", 422)
    return fields[b"file"], fields[b"language"]


@router.post("/stt")
async def stt(request: Request, complete: bool = False, client: httpx.AsyncClient = Depends(outbound_client)):
    config = CloudConfig()
    if not config.sarvam_key:
        raise CloudError("key_not_set", 503)
    audio, language = await parse_upload(request, 4 * 1024 * 1024 if complete else MAX_AUDIO)
    duration = None
    if complete:
        try:
            if audio[2].split(";")[0].lower() != "audio/webm":
                raise ValueError("unsupported audio type")
            duration = webm_duration_ms(audio[1])
            audio = ("visit.webm", audio[1], "audio/webm")
        except ValueError:
            raise CloudError("invalid_upload", 422) from None
        if duration > 121_000:
            raise CloudError("audio_too_long", 422)
    with request_connection(request) as conn:
        people = list_beneficiaries(conn)
    reserve(request, config)
    terms = keyterms(people, language)
    method = transcribe_batch if duration is not None and duration > 30_000 else transcribe
    result = await method(client, config, audio, language, terms)
    if complete:
        result["duration_ms"] = round(duration)
        result["transport"] = "batch" if method is transcribe_batch else "rest"
    return result
