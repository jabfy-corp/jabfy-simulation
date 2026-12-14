"""Smart plug with energy metering (Tapo P110 style)."""

from __future__ import annotations

import math
import random
from typing import Any

from .base import CommandResult, Device

MAX_LOAD_W = 3680.0
VARIATION = 0.05


class SmartPlug(Device):
    """Switchable plug reporting power (W) and cumulative energy (kWh).

    The plug does not know what is plugged in: power follows an adjustable load
    (default: a desktop PC) with a small variation, and is 0 W when switched off.
    Energy accumulates with simulated time, only while on. Accepts: turn_on, turn_off, toggle.
    """

    device_type = "smart_plug"

    def __init__(
        self,
        *,
        state: bool = False,
        load_w: float = 105.0,
        energy_kwh: float = 0.0,
        seed: int | None = None,
        **kwargs: Any,
    ) -> None:
        super().__init__(**kwargs)
        if isinstance(load_w, bool) or not isinstance(load_w, int | float) \
                or not math.isfinite(load_w) or not 0 <= load_w <= MAX_LOAD_W:
            raise ValueError(f"load_w must be a number from 0 to {MAX_LOAD_W:g} W")
        self.state = state
        self.load_w = float(load_w)
        self.energy_kwh = float(energy_kwh)
        self._rng = random.Random(seed)
        self.power_w = self._sample() if state else 0.0

    def _sample(self) -> float:
        return self.load_w * (1 + self._rng.uniform(-VARIATION, VARIATION))

    def tick(self, elapsed_ms: int) -> bool:
        if self.state:
            self.power_w = self._sample()
            self.energy_kwh += self.power_w * elapsed_ms / 3_600_000_000
        return super().tick(elapsed_ms)

    def apply_command(self, action: str, params: dict[str, Any] | None = None) -> CommandResult:
        a = action.lower()
        if a not in ("turn_on", "turn_off", "toggle"):
            return CommandResult(False, f"unknown action '{action}'")
        self.state = {"turn_on": True, "turn_off": False, "toggle": not self.state}[a]
        self.power_w = self._sample() if self.state else 0.0
        return CommandResult(True, f"plug {'on' if self.state else 'off'}")

    def get_state(self) -> dict[str, Any]:
        return {
            "state": "ON" if self.state else "OFF",
            "power": round(self.power_w, 1),
            "energy": round(self.energy_kwh, 4),
        }
