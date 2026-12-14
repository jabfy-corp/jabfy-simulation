"""Lighting device state machines."""

from __future__ import annotations

import math
from typing import Any

from .base import CommandResult, Device


class OnOffLight(Device):
    """Simple on/off light. Accepts: turn_on, turn_off, toggle."""

    device_type = "on_off_light"

    def __init__(self, *, state: bool = False, **kwargs: Any) -> None:
        super().__init__(**kwargs)
        self.state = state  # False = OFF, True = ON

    def apply_command(self, action: str, params: dict[str, Any] | None = None) -> CommandResult:
        a = action.lower()
        if a == "turn_on":
            self.state = True
            return CommandResult(True, "turned on")
        if a == "turn_off":
            self.state = False
            return CommandResult(True, "turned off")
        if a == "toggle":
            self.state = not self.state
            return CommandResult(True, f"toggled → {'ON' if self.state else 'OFF'}")
        return CommandResult(False, f"unknown action '{action}'")

    def get_state(self) -> dict[str, Any]:
        return {"state": "ON" if self.state else "OFF"}


class DimmerLight(OnOffLight):
    """Dimmable light. Adds: set_brightness (0–254)."""

    device_type = "dimmer_light"

    def __init__(self, *, brightness: int = 0, **kwargs: Any) -> None:
        super().__init__(**kwargs)
        self.brightness = max(0, min(254, brightness))

    def apply_command(self, action: str, params: dict[str, Any] | None = None) -> CommandResult:
        a = action.lower()
        if a == "set_brightness":
            raw = (params or {}).get("brightness", 254)
            self.brightness = max(0, min(254, int(raw)))
            self.state = self.brightness > 0
            return CommandResult(True, f"brightness → {self.brightness}")
        result = super().apply_command(action, params)
        if result.success and self.state and self.brightness == 0:
            self.brightness = 254  # default brightness on turn_on
        return result

    def get_state(self) -> dict[str, Any]:
        return {"state": "ON" if self.state else "OFF", "brightness": self.brightness}


KELVIN_MIN, KELVIN_MAX = 2500, 6500


def _is_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _hue_to_rgb(hue: int, saturation: int) -> dict[str, int]:
    """Full-value colour for an integer hue (0-360) and saturation (0-100)."""
    h, s = (hue % 360) / 60, saturation / 100
    sector, frac = int(h), h - int(h)
    p, q, t = 1 - s, 1 - s * frac, 1 - s * (1 - frac)
    r, g, b = [(1, t, p), (q, 1, p), (p, 1, t), (p, q, 1), (t, p, 1), (1, p, q)][sector]
    return {"r": int(r * 255 + 1e-9), "g": int(g * 255 + 1e-9), "b": int(b * 255 + 1e-9)}


def _rgb_to_hs(r: int, g: int, b: int) -> tuple[int, int]:
    high, low = max(r, g, b), min(r, g, b)
    if high == low:
        return 0, 0
    delta = high - low
    if high == r:
        hue = 60 * (((g - b) / delta) % 6)
    elif high == g:
        hue = 60 * ((b - r) / delta + 2)
    else:
        hue = 60 * ((r - g) / delta + 4)
    return round(hue) % 360, round(delta / high * 100)


def _kelvin_to_rgb(kelvin: int) -> dict[str, int]:
    """Approximate display colour of a white (Tanner Helland curve)."""
    t = kelvin / 100
    r = 255 if t <= 66 else 329.698727446 * (t - 60) ** -0.1332047592
    g = 99.4708025861 * math.log(t) - 161.1195681661 if t <= 66 else 288.1221695283 * (t - 60) ** -0.0755148492
    b = 255 if t >= 66 else 0 if t <= 19 else 138.5177312231 * math.log(t - 10) - 305.0447927307
    return {"r": max(0, min(255, round(r))), "g": max(0, min(255, round(g))),
            "b": max(0, min(255, round(b)))}


class RGBBulb(DimmerLight):
    """Wi-Fi colour bulb modelled on the Tapo L530.

    Colour mode keeps an integer hue (0-360) and saturation (0-100); the red, green, blue
    input only picks the hue and saturation, brightness is a separate setting. White mode
    keeps a colour temperature of 2500-6500 K. Brightness, colour and white level survive
    switching off. Changing them while off stores them without switching the bulb on.
    Adds: set_color, set_color_temp.
    """

    device_type = "rgb_bulb"

    def __init__(self, **kwargs: Any) -> None:
        super().__init__(**kwargs)
        self.hue = 0
        self.saturation = 0
        self.kelvin = 4000
        self.color_mode = "hs"

    def _current_color(self) -> dict[str, int]:
        if self.color_mode == "color_temp":
            return _kelvin_to_rgb(self.kelvin)
        return _hue_to_rgb(self.hue, self.saturation)

    @property
    def color(self) -> dict[str, int]:
        return self._current_color()

    def apply_command(self, action: str, params: dict[str, Any] | None = None) -> CommandResult:
        a = action.lower()
        params = params or {}
        if a == "set_brightness":
            value = params.get("brightness")
            if not _is_int(value) or not 0 <= value <= 254:
                return CommandResult(False, "brightness must be an integer from 0 to 254")
            if value == 0:
                self.state = False
                return CommandResult(True, "brightness 0 → off")
            self.brightness = value
            return CommandResult(True, f"brightness → {self.brightness}")
        if a == "set_color":
            color = params.get("color")
            if (not isinstance(color, dict) or set(color) != {"r", "g", "b"}
                    or not all(_is_int(v) and 0 <= v <= 255 for v in color.values())):
                return CommandResult(False, "color must be r, g, b integers from 0 to 255")
            self.hue, self.saturation = _rgb_to_hs(color["r"], color["g"], color["b"])
            self.color_mode = "hs"
            return CommandResult(True, f"color → hue {self.hue}, saturation {self.saturation}")
        if a == "set_color_temp":
            kelvin = params.get("temperature")
            if not _is_int(kelvin) or not KELVIN_MIN <= kelvin <= KELVIN_MAX:
                return CommandResult(False, f"temperature must be an integer from {KELVIN_MIN} to {KELVIN_MAX} K")
            self.kelvin = kelvin
            self.color_mode = "color_temp"
            return CommandResult(True, f"white → {kelvin} K")
        return super().apply_command(action, params)

    def get_state(self) -> dict[str, Any]:
        return {
            "state": "ON" if self.state else "OFF", "brightness": self.brightness,
            "color_mode": self.color_mode, "hue": self.hue, "saturation": self.saturation,
            "color": self._current_color(), "color_temp": round(1_000_000 / self.kelvin),
        }
