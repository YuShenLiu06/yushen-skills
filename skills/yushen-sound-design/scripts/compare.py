#!/usr/bin/env python3
"""Read two local PCM WAVs. Print measurements and attenuation advice, never audio."""
import argparse
import json
import math
from pathlib import Path
import re
import subprocess

try:
    import numpy as np
except ImportError:
    raise SystemExit("请在有 NumPy 的 Python 环境中运行")


def command(args):
    result = subprocess.run(args, capture_output=True, text=True)
    if result.returncode:
        raise ValueError(result.stderr.strip()[-600:])
    return result.stdout, result.stderr


def source(path):
    args = ["-protocol_whitelist", "file", "-f", "wav", "-i", str(path.resolve(strict=True))]
    info, _ = command(["ffprobe", "-v", "error", *args, "-of", "json", "-show_entries",
                       "stream=codec_name,sample_rate,channels"])
    stream, = json.loads(info)["streams"]
    rate, channels = int(stream["sample_rate"]), stream["channels"]
    if not re.fullmatch(r"pcm_(?:u8|[sf]\d+le)", stream["codec_name"]) or channels not in (1, 2):
        raise ValueError("需要单声道或双声道线性 PCM WAV")
    return ["ffmpeg", "-nostdin", "-nostats", "-hide_banner", "-xerror", *args], rate, channels


def meter(src, filters, key):
    chain = filters + ["ebur128=peak=true:framelog=verbose"]
    _, log = command([*src, "-af", ",".join(chain), "-f", "null", "-"])
    summary = log.rsplit("Summary:", 1)[-1]
    match = re.search(rf"^\s*{key}:\s+([-+0-9.inf]+)", summary, re.M)
    if not match or not math.isfinite(float(match[1])):
        raise ValueError(f"无法测量 {key}，检查静音和 FFmpeg ebur128 真峰支持")
    return float(match[1])


def spread(power):
    if min(power) <= 0:
        return None  # full silent frames have no finite dB value
    low, high = np.percentile(10 * np.log10(power), [5, 95])
    return round(float(high - low), 2)


def texture(src, rate, channels, first, last, bands):
    size = round(rate / 4)
    freq = np.fft.rfftfreq(size, 1 / rate)
    masks = [(freq >= low) & (freq < high) for low, high in bands]
    if not all(mask.any() for mask in masks):
        raise ValueError("分析频带不含 FFT 频点，请扩大范围")
    taper = np.hanning(size)[:, None]
    powers, centers, local = [], [], [[] for _ in bands]
    trim = f"atrim=start_sample={first}:end_sample={last}"
    args = [*src, "-v", "error", "-af", trim, "-f", "f32le", "pipe:1"]
    # One frame at a time. Sum channel powers to avoid phase cancellation.
    frames = 0
    with subprocess.Popen(args, stdout=subprocess.PIPE) as proc:
        while True:
            raw = proc.stdout.read(size * channels * 4)
            x = np.frombuffer(raw, dtype="<f4").reshape(-1, channels).astype(float)
            if not np.isfinite(x).all():
                raise ValueError("音频含非有限值")
            frames += len(x)
            if len(x) < size:
                break
            powers.append(np.mean(x ** 2))
            spec = np.sum(np.abs(np.fft.rfft(x * taper, axis=0)) ** 2, axis=1)
            if spec.sum():
                centers.append(np.sum(freq * spec) / spec.sum())
            for group, mask in zip(local, masks):
                group.append(spec[mask].sum())
        if proc.wait() or frames != last - first:
            raise ValueError("解码失败或所选窗口超出音频长度")
    if not centers:
        raise ValueError("请检查稳态窗口是否静音或无效")
    return {
        "windows": len(powers),
        "zero_power_windows": powers.count(0),
        "rms_spread_db": spread(powers),
        "mean_centroid_hz": round(float(np.mean(centers)), 1),
        "band_spread_db": {f"{a}-{b}": spread(g) for (a, b), g in zip(bands, local)},
    }


def compare(opts):
    left, right = source(opts.a), source(opts.b)
    if left[1:] != right[1:]:
        raise ValueError("采样率或声道数不同，请先用同一输出格式导出")
    rate, channels = left[1:]
    first, last = round(opts.start * rate), round(opts.end * rate)
    if first < 0 or last - first < rate:
        raise ValueError("请指定至少 1 秒的共同稳态窗口")
    bands = opts.band or [(700, 1600), (1800, 3800)]
    if any(not 0 <= a < b <= rate / 2 for a, b in bands):
        raise ValueError("频带须在 0 到采样率一半之间，且下界小于上界")
    result = dict(rate_hz=rate, channels=channels, samples=[first, last],
                  meter_offset_db=opts.offset_db)
    for label, (src, _, _) in zip("AB", (left, right)):
        metrics = texture(src, rate, channels, first, last, bands)
        filters = [f"atrim=start_sample={first}:end_sample={last}", "asetpts=PTS-STARTPTS",
                   f"volume={opts.offset_db}dB:precision=double"]
        loudness = meter(src, filters, "I")
        if loudness <= -70:
            raise ValueError(f"{label} 低于计量门限，请核对窗口或使用共同的计量偏移")
        metrics["steady_lufs"] = round(loudness - opts.offset_db, 1)
        # Flush the true-peak resampler even if the last sample is the loudest.
        metrics["file_true_peak_dbtp"] = meter(src, ["apad=pad_dur=0.1"], "Peak")
        if loudness < -60:
            result["warning"] = "接近绝对门限，请用更大的共同计量偏移复核响度差"
        result[label] = metrics
    delta = round(result["B"]["steady_lufs"] - result["A"]["steady_lufs"], 1)
    result["B_minus_A_lu"] = delta
    result["suggested_trim_db"] = None if "warning" in result else {
        "A": min(0, delta), "B": min(0, -delta)}
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("a", type=Path)
    parser.add_argument("b", type=Path)
    parser.add_argument("--start", type=float, required=True, help="稳态开始秒数")
    parser.add_argument("--end", type=float, required=True, help="稳态结束秒数，不含终点")
    parser.add_argument("--band", type=int, nargs=2, action="append", metavar=("LOW", "HIGH"),
                        help="分析频带 Hz，可重复，默认 700–1600 和 1800–3800")
    parser.add_argument("--offset-db", type=int, default=0, help="两段共同计量偏移，报告时扣回")
    try:
        print(json.dumps(compare(parser.parse_args()), indent=2, allow_nan=False))
    except (ValueError, OverflowError, OSError, KeyError) as error:
        parser.error(str(error))
