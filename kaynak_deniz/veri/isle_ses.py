"""c172p engine/aircraft sounds (GPL-2.0) -> 22.05 kHz mono 16-bit WAV pack."""
import os, sys, io, wave
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
import paket

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
D = os.path.join(ROOT, '_ham', 'ucak', 'Sounds')
NAMES = ['engine', 'engine-idle', 'engine-start', 'engine-crank', 'engine-cut', 'stall2', 'flaps-motor', 'tires-rolling-asphalt',
         'tires-rolling-gravel', 'tires-screech-asphalt', 'click', 'trim', 'crash', 'gyro', 'lever', 'keys', 'rudder-trim']
SR = 22050
ents = []
for n in NAMES:
    w = wave.open(os.path.join(D, n + '.wav'), 'rb')
    ch, sw, sr, nf = w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes()
    raw = w.readframes(nf)
    w.close()
    if sw == 2:
        a = np.frombuffer(raw, '<i2').astype(np.float32) / 32768
    elif sw == 1:
        a = (np.frombuffer(raw, np.uint8).astype(np.float32) - 128) / 128
    else:
        a = np.frombuffer(raw, '<i4').astype(np.float32) / 2147483648
    a = a.reshape(-1, ch).mean(1)
    if sr != SR:
        t = np.arange(int(len(a) * SR / sr)) * sr / SR
        a = np.interp(t, np.arange(len(a)), a)
    out = io.BytesIO()
    o = wave.open(out, 'wb'); o.setnchannels(1); o.setsampwidth(2); o.setframerate(SR)
    o.writeframes((np.clip(a, -1, 1) * 32767).astype('<i2').tobytes()); o.close()
    ents.append((n, out.getvalue()))
    print(n, sr, ch, round(len(a) / SR, 2), 's')
files, size = paket.pack('ses', ents, {'sr': SR})
print(files, size / 1e6, 'MB')
