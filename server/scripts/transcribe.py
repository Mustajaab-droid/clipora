import json
import os
import sys
import wave
from pathlib import Path

os.environ.setdefault("HF_HUB_DISABLE_XET", "1")

import numpy as np
from faster_whisper import WhisperModel

model = WhisperModel(
    os.environ.get("CLIPORA_WHISPER_MODEL", "base.en"),
    device="cpu",
    compute_type="int8",
    download_root=os.environ.get("CLIPORA_WHISPER_DIR") or str(Path(__file__).resolve().parent.parent / ".whisper-models"),
)
with wave.open(sys.argv[1], "rb") as audio_file:
    if (audio_file.getframerate(), audio_file.getnchannels(), audio_file.getsampwidth()) != (16000, 1, 2):
        raise ValueError("Expected 16 kHz mono PCM WAV from the Clipora server.")
    waveform = np.frombuffer(audio_file.readframes(audio_file.getnframes()), dtype="<i2").astype(np.float32) / 32768.0

segments, _ = model.transcribe(waveform, language="en", word_timestamps=True, vad_filter=True)
words = [
    {"word": word.word, "start": word.start, "end": word.end}
    for segment in segments
    for word in (segment.words or [])
]
print(json.dumps(words))
