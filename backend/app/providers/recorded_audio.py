"""Read the timestamps of the Opus/WebM container produced by MediaRecorder."""

from collections.abc import Iterator
from itertools import islice


def vint(audio: bytes, offset: int, end: int, strip: bool) -> tuple[int, int, bool]:
    if offset >= end or not audio[offset]:
        raise ValueError("invalid EBML integer")
    bit = 128
    size = 1
    while not audio[offset] & bit:
        size += 1
        bit >>= 1
    if offset + size > end or (not strip and size > 4):
        raise ValueError("truncated EBML integer")
    value = int.from_bytes(audio[offset:offset + size], "big")
    if strip:
        value ^= 1 << (7 * size)
    return value, offset + size, strip and value == (1 << (7 * size)) - 1


def elements(audio: bytes, start: int, end: int, unknown_segment=False) -> Iterator[tuple[int, int, int]]:
    while start < end:
        tag, offset, _ = vint(audio, start, end, False)
        size, begin, unknown = vint(audio, offset, end, True)
        if unknown and not (unknown_segment and tag == 0x18538067):
            raise ValueError("unexpected unknown EBML length")
        start = end if unknown else begin + size
        if start > end:
            raise ValueError("truncated EBML element")
        yield tag, begin, start


def webm_duration_ms(audio: bytes) -> float:
    top = list(islice(elements(audio, 0, len(audio), unknown_segment=True), 3))
    if [tag for tag, _, _ in top] != [0x1A45DFA3, 0x18538067]:
        raise ValueError("expected WebM header and segment")
    if not any(tag == 0x4282 and audio[a:b] == b"webm" for tag, a, b in elements(audio, *top[0][1:])):
        raise ValueError("expected WebM document type")
    scale = 1_000_000
    opus = False
    first = last = None
    for tag, start, end in elements(audio, *top[1][1:]):
        if tag == 0x1549A966:
            for field, a, b in elements(audio, start, end):
                if field == 0x2AD7B1:
                    if not 0 < b - a <= 8:
                        raise ValueError("invalid timestamp scale")
                    scale = int.from_bytes(audio[a:b], "big")
        elif tag == 0x1654AE6B:
            for entry, a, b in elements(audio, start, end):
                if entry == 0xAE:
                    opus |= any(field == 0x86 and audio[c:d] == b"A_OPUS" for field, c, d in elements(audio, a, b))
        elif tag == 0x1F43B675:
            timestamp = None
            for field, a, b in elements(audio, start, end):
                if field == 0xE7 and 0 < b - a <= 8:
                    timestamp = int.from_bytes(audio[a:b], "big")
                elif field == 0xA3:
                    _, index, _ = vint(audio, a, b, True)
                    if timestamp is None or index + 3 >= b:
                        raise ValueError("invalid audio block")
                    time = timestamp + int.from_bytes(audio[index:index + 2], "big", signed=True)
                    first = time if first is None else min(first, time)
                    last = time if last is None else max(last, time)
    if not opus or first is None or not 0 < scale <= 1_000_000_000:
        raise ValueError("missing Opus audio")
    # Include the maximum Opus packet duration in the REST/Batch routing bound.
    return max(last, last - first) * scale / 1_000_000 + 120
