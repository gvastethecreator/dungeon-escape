"""Shared audio export for the original score and foley. Requires numpy, scipy,
soundfile with Opus support and pyloudnorm. The source libraries are listed in docs/AUDIO.md."""
from pathlib import Path

import numpy as np
import pyloudnorm as pyln
import soundfile as sf
from scipy.signal import butter, sosfilt

ROOT = Path(__file__).resolve().parents[1]
BANK = ROOT / "public/assets/audio/dungeon"
SR = 48000



def band(x, lo, hi):
    return sosfilt(butter(2, [lo, hi], btype="bandpass", fs=SR, output="sos"), x, axis=0)


def export(path, x, lufs, loop=False):
    # Measure very short transients on a shorter window instead of padding with silence.
    meter = pyln.Meter(SR, block_size=min(.4, len(x) / SR * .95))
    if not loop:
        n = min(len(x) // 4, 960)
        x[:48] *= np.linspace(0, 1, 48)
        x[-n:] *= np.linspace(1, 0, n)
    x *= 10 ** ((lufs - meter.integrated_loudness(x)) / 20)
    music = path.suffix == ".ogg"
    ceiling = .81 if music else .66
    x = ceiling * np.tanh(x / ceiling)
    # Bounded writes avoid a stack overflow in the Windows Vorbis encoder.
    with sf.SoundFile(path, "w", samplerate=SR, channels=2 if music else 1,
                      format="OGG", subtype="VORBIS" if music else "OPUS",
                      compression_level=.72 if music else .70) as stream:
        for i in range(0, len(x), 4096):
            stream.write(x[i:i+4096])
    y, rate = sf.read(path)
    peak = np.max(np.abs(y))
    level = meter.integrated_loudness(y)
    if rate != SR or len(y) != len(x) or not 0 < peak < 1 or not np.isfinite(level):
        raise ValueError((path, rate, len(y), len(x), peak, level))
    print(f"{path.name} {len(y)/SR:.3f}s {level:.1f} LUFS {20*np.log10(peak):.1f} dBFS")
