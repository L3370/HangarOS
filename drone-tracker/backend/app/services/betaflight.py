import re
from typing import Any

FW_PATTERN = re.compile(r"#\s*Betaflight\s*/\s*\S+\s*\([^)]+\)\s*([0-9]+\.[0-9]+\.[0-9]+)", re.IGNORECASE)
SET_PID_PATTERN = re.compile(r"^set\s+([pidf]_(?:roll|pitch|yaw)|d_min_(?:roll|pitch|yaw))\s*=\s*(\d+)", re.MULTILINE)


def parse_betaflight_diff(raw_text: str) -> tuple[str, dict[str, Any]]:
    """Extracts firmware version and Roll/Pitch/Yaw PID gains from a pasted CLI diff."""
    fw_match = FW_PATTERN.search(raw_text)
    firmware = f"BF {fw_match.group(1)}" if fw_match else "BF Custom"

    pids: dict[str, dict[str, int]] = {
        "roll": {},
        "pitch": {},
        "yaw": {},
    }
    for key, val in SET_PID_PATTERN.findall(raw_text):
        gain, axis = key.rsplit("_", 1)  # e.g., p_roll -> ("p", "roll")
        pids[axis][gain] = int(val)

    return firmware, pids