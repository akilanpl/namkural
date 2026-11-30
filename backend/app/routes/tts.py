from ..providers.sarvam_health import observe
import httpx
from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from ..config import CloudConfig
from ..models import Language
from ..providers.limits import CloudError, outbound_client
from ..providers.sarvam_tts import synthesize

router = APIRouter()


class TtsRequest(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    language: Language


@router.post("/tts")
async def tts(payload: TtsRequest, request: Request, client: httpx.AsyncClient = Depends(outbound_client)):
    config = CloudConfig()
    if not config.sarvam_key:
        raise CloudError("key_not_set", 503)
    cache = request.app.state.tts_cache
    path = cache.path(payload.text, payload.language, config.tts_model, config.speaker, config.pace)
    audio = await run_in_threadpool(cache.read, path)
    if audio is not None:
        return Response(audio, media_type="audio/wav", headers={"X-Cache": "hit"})
    audio = await observe(request, config, "tts", lambda: synthesize(client, config, payload.text, payload.language))
    await run_in_threadpool(cache.write, path, audio)
    return Response(audio, media_type="audio/wav", headers={"X-Cache": "miss"})
