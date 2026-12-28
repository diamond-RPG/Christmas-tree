"""Generate timed lyrics from local audio using OpenAI Whisper.

Install openai-whisper, av and numpy, then run:
    python generate_lyrics.py
An optional audio path can be supplied as the first argument.
"""
from pathlib import Path
import sys
import torch
import whisper
import av
import numpy as np

def decode_audio(path: str):
    resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
    chunks = []
    with av.open(path) as container:
        for frame in container.decode(audio=0):
            for converted in resampler.resample(frame):
                chunks.append(converted.to_ndarray().reshape(-1))
        for converted in resampler.resample(None):
            chunks.append(converted.to_ndarray().reshape(-1))
    return np.concatenate(chunks).astype(np.float32) / 32768.0

ROOT = Path(__file__).resolve().parent
AUDIO = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / "public/music/lonely-christmas.mp3"
OUTPUT = ROOT / "public/music/lonely-christmas.lrc"

def timestamp(seconds: float) -> str:
    centiseconds = round(max(0, seconds) * 100)
    minutes, remainder = divmod(centiseconds, 6000)
    secs, fraction = divmod(remainder, 100)
    return f"[{minutes:02d}:{secs:02d}.{fraction:02d}]"

def main() -> None:
    if not AUDIO.is_file():
        raise FileNotFoundError(AUDIO)
    torch.set_num_threads(min(4, torch.get_num_threads()))
    model = whisper.load_model("base", device="cpu")
    audio = decode_audio(str(AUDIO))
    result = model.transcribe(audio, fp16=False, verbose=None, condition_on_previous_text=False)
    lines = [
        timestamp(segment["start"]) + segment["text"].strip()
        for segment in result["segments"]
        if segment["text"].strip() and segment["no_speech_prob"] < 0.65
    ]
    if not lines:
        raise RuntimeError("No recognizable vocals found in the audio.")
    OUTPUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Saved {len(lines)} timed lines to {OUTPUT}")

if __name__ == "__main__":
    main()