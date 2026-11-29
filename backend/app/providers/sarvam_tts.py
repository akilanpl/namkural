import base64
import binascii

from ..config import LOCALES, CloudConfig
from .limits import CloudError, post, require_success

URL = "https://api.sarvam.ai/text-to-speech"


async def synthesize(client, config: CloudConfig, text: str, language: str) -> bytes:
    payload = {"text": text, "language_code": LOCALES[language], "model": config.tts_model,
               "pace": config.pace, "speech_sample_rate": 22050,
               "enable_preprocessing": True, "output_audio_codec": "wav"}
    if config.tts_model != "bulbul:v4-flash" or config.speaker:
        payload["speaker"] = config.speaker
    response = await post(client, URL, config.tts_timeout,
                          headers={"api-subscription-key": config.sarvam_key}, json=payload)
    require_success(response)
    try:
        audio = base64.b64decode(response.json()["audios"][0], validate=True)
        if audio[:4] == b"RIFF" and audio[8:12] == b"WAVE":
            return audio
    except (ValueError, TypeError, KeyError, IndexError, binascii.Error):
        pass
    raise CloudError("upstream_error", 502)
