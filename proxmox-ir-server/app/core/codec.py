from __future__ import annotations
import math

PRONTO_CLOCK_FACTOR = 4145146


def parse_raw_pulses(raw_text: str) -> list[int]:
    tokens = raw_text.replace(",", " ").replace(";", " ").split()
    out: list[int] = []
    for tok in tokens:
        cleaned = tok.strip().lstrip("+-")
        if cleaned.isdigit():
            val = int(cleaned)
            if val > 0:
                out.append(val)
    return out


def raw_to_pronto(pulses_us: list[int], freq_hz: int = 38000) -> str:
    if not pulses_us:
        return ""
    safe_freq = max(20000, min(60000, int(freq_hz)))
    freq_word = round(PRONTO_CLOCK_FACTOR / safe_freq)
    period_us = 1_000_000.0 / safe_freq
    even = list(pulses_us) if len(pulses_us) % 2 == 0 else [*pulses_us, 40000]
    pairs = len(even) // 2
    words = [0x0000, freq_word, 0x0000, pairs]
    for p in even:
        words.append(max(1, min(0xFFFF, round(p / period_us))))
    return " ".join(f"{w:04X}" for w in words)


def pronto_to_raw(pronto_hex: str) -> tuple[list[int], int]:
    tokens = pronto_hex.strip().split()
    if len(tokens) < 4:
        raise ValueError("Pronto hex must contain at least 4 header words.")
    words = [int(t, 16) for t in tokens]
    if words[0] != 0x0000 or words[1] == 0:
        raise ValueError("Only standard learned raw Pronto format (0000) is supported.")
    freq_hz = round(PRONTO_CLOCK_FACTOR / words[1])
    period_us = 1_000_000.0 / freq_hz
    expected = (words[2] + words[3]) * 2
    data_words = words[4 : 4 + expected]
    if len(data_words) < 2:
        raise ValueError("Pronto hex contains no pulse pairs.")
    return [round(c * period_us) for c in data_words], freq_hz


def to_flipper_ir(name: str, pulses_us: list[int], freq_hz: int = 38000, duty_cycle: float = 0.33) -> str:
    safe_name = "".join(c for c in name if c.isalnum() or c in "_- ").strip().replace(" ", "_") or "BUTTON"
    return "\n".join(
        [
            "Filetype: IR signals file",
            "Version: 1",
            f"name: {safe_name}",
            "type: raw",
            f"frequency: {freq_hz}",
            f"duty_cycle: {duty_cycle:.6f}",
            "data: " + " ".join(str(p) for p in pulses_us),
        ]
    )


def analyze_signal_quality(pulses_us: list[int], freq_hz: int) -> dict:
    if len(pulses_us) < 6:
        return {
            "score": 0,
            "status": "fail",
            "issues": ["Fewer than 6 pulse edges captured. Hold remote 15-30 cm from IR window and retry."],
        }

    score = 100
    issues: list[str] = []

    if not (33000 <= freq_hz <= 42000):
        score -= 22
        issues.append(f"Off-nominal carrier frequency ({freq_hz / 1000:.1f} kHz); typical IR uses 36-40 kHz.")

    if min(pulses_us) < 180:
        score -= 25
        issues.append(f"Short noise spike detected ({min(pulses_us)} us). Shield sensor from ambient LED glare.")

    if len(pulses_us) % 2 == 1:
        score -= 18
        issues.append("Odd edge count detected; trailing frame may be clipped.")

    if max(pulses_us) > 65000:
        score -= 15
        issues.append(f"Gap exceeds 65 ms ({max(pulses_us)} us); repeat frame may have dropped.")

    marks = [pulses_us[i] for i in range(2, len(pulses_us), 2) if pulses_us[i] < 1500]
    if len(marks) >= 4:
        avg = sum(marks) / len(marks)
        var = sum((m - avg) ** 2 for m in marks) / len(marks)
        cv = (math.sqrt(var) / avg) * 100 if avg > 0 else 0
        if cv > 18:
            score -= 20
            issues.append(f"High pulse timing jitter ({cv:.1f}% CV). Check remote battery.")
        elif cv > 10:
            score -= 8
            issues.append(f"Moderate jitter ({cv:.1f}% CV). Consider re-learning closer.")

    score = max(0, min(100, score))
    status = "pass" if score >= 82 else "warning" if score >= 55 else "fail"
    return {"score": score, "status": status, "issues": issues}
